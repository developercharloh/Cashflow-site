import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  encryptTelegramBotToken,
  notifyAdminTelegram,
} from "../src/lib/admin-telegram";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  update: vi.fn(),
  deliveryUpdates: [] as Record<string, unknown>[],
  warn: vi.fn(),
  usersTable: { id: "users.id", name: "users.name", uid: "users.uid" },
  settingsTable: { id: "admin_telegram_settings.id" },
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select, update: mocks.update },
  usersTable: mocks.usersTable,
  adminTelegramSettingsTable: mocks.settingsTable,
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  count: vi.fn(() => "count(*)"),
}));

vi.mock("../src/lib/logger", () => ({
  logger: { warn: mocks.warn },
}));

function queryFor(results: unknown[]) {
  let query: Record<string, any>;
  query = {
    from: vi.fn(() => query),
    where: vi.fn(async () => results),
    then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(results).then(resolve, reject),
  };
  return query;
}

function queueSettingsAndUser(name = "Maya\nInjected text", uid = "A1B2C3D4E5", totalUsers?: number) {
  mocks.selectResults.push(
    [{
      id: 1,
      encryptedBotToken: encryptTelegramBotToken("12345:FAKE_TOKEN_FOR_TESTING_ONLY"),
      botUsername: "LipwaTestBot",
      chatId: "12345",
    }],
    [{ name, uid }],
  );
  if (totalUsers !== undefined) mocks.selectResults.push([{ totalUsers }]);
}

beforeEach(() => {
  process.env.SESSION_SECRET = "test-session-secret";
  mocks.selectResults.length = 0;
  mocks.deliveryUpdates.length = 0;
  mocks.select.mockImplementation(() => queryFor(mocks.selectResults.shift() ?? []));
  mocks.update.mockImplementation(() => ({
    set: (values: Record<string, unknown>) => ({
      where: async () => {
        mocks.deliveryUpdates.push(values);
      },
    }),
  }));
});

afterEach(() => {
  delete process.env.SESSION_SECRET;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("admin Telegram notifications", () => {
  it("sends emoji-labeled signup, KYC, top-up, and withdrawal summaries", async () => {
    queueSettingsAndUser(undefined, undefined, 13);
    queueSettingsAndUser();
    queueSettingsAndUser();
    queueSettingsAndUser();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await notifyAdminTelegram({ type: "signup", userId: 9 });
    await notifyAdminTelegram({ type: "kyc_request", userId: 9 });
    await notifyAdminTelegram({
      type: "topup",
      userId: 9,
      amount: 4.5,
      method: "M-Pesa Express",
    });
    await notifyAdminTelegram({
      type: "withdrawal",
      userId: 9,
      amount: 2,
      method: "mpesa",
    });

    const sent = fetchMock.mock.calls.map((call) => JSON.parse(String(call[1]?.body)));
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sent[0]).toMatchObject({
      chat_id: "12345",
      text: "👤 New user signup\nName: Maya Injected text\nUser ID: A1B2C3D4E5\nTotal users: 13",
    });
    expect(sent[1].text).toBe("🪪 New KYC request\nName: Maya Injected text\nUser ID: A1B2C3D4E5\nStatus: Pending review");
    expect(sent[2].text).toContain("✅ Wallet top-up confirmed\nName: Maya Injected text");
    expect(sent[2].text).toContain("User ID: A1B2C3D4E5");
    expect(sent[2].text).toContain("Amount: $4.50\nMethod: M-Pesa Express");
    expect(sent[3].text).toContain("💸 Withdrawal requested\nName: Maya Injected text");
    expect(sent[3].text).toContain("User ID: A1B2C3D4E5");
    expect(sent[3].text).toContain("Amount: $2.00\nMethod: mpesa");
    expect(sent.some((message) => /accountDetails|phone|password/i.test(message.text))).toBe(false);
  });

  it("never substitutes the internal numeric database ID when a public UID is unavailable", async () => {
    queueSettingsAndUser("Maya", "1", 13);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await notifyAdminTelegram({ type: "signup", userId: 1 });

    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.text).toContain("User ID: Unavailable");
    expect(sent.text).toContain("Total users: 13");
    expect(sent.text).not.toContain("Total users: Unavailable");
    expect(sent.text).not.toContain("User ID: 1");
  });

  it("does not send a signup alert with a missing total instead of a number", async () => {
    queueSettingsAndUser("Maya", "A1B2C3D4E5");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(notifyAdminTelegram({ type: "signup", userId: 9 })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "signup" }),
      "Could not prepare an admin Telegram notification",
    );
  });

  it("sends a support inbox link with a short preview that omits sensitive lines and numbers", async () => {
    queueSettingsAndUser("Maya", "A1B2C3D4E5");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await notifyAdminTelegram({
      type: "support_message",
      userId: 9,
      body: "I need help with my balance. Call me at +254 712 345 678.\nMy M-Pesa payout is 0712345678.\nPlease check this soon.",
      hasImage: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.text).toContain("💬 New support message");
    expect(sent.text).toContain("Name: Maya\nUser ID: A1B2C3D4E5");
    expect(sent.text).toContain("Message preview: I need help with my balance. Call me at [number removed]. Please check this soon.");
    expect(sent.text).toContain("Open support inbox: https://taskearn-admin.vercel.app/admin/support");
    expect(sent.text).not.toMatch(/254|712|payout|imagePaths|photo/i);
  });

  it("does not include image content or credential values in an image-only alert", async () => {
    queueSettingsAndUser("Maya");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await notifyAdminTelegram({
      type: "support_message",
      userId: 9,
      body: "My password is secret123",
      hasImage: true,
    });

    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.text).toContain("Message preview: Image attachment (not included)");
    expect(sent.text).not.toContain("secret123");
  });

  it("does not send when there is no saved private chat", async () => {
    mocks.selectResults.push([]);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(notifyAdminTelegram({ type: "signup", userId: 9 })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries one failed send and never throws into the user action", async () => {
    queueSettingsAndUser("Maya", "A1B2C3D4E5", 13);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ ok: false }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true, result: {} }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(notifyAdminTelegram({ type: "signup", userId: 9 })).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.warn).not.toHaveBeenCalled();
    expect(mocks.deliveryUpdates[0]).toHaveProperty("lastSuccessfulDeliveryAt");
  });

  it("records concise delivery failure metadata without message details", async () => {
    queueSettingsAndUser("Private user name");
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ ok: false, error_code: 401, description: "Unauthorized" }),
    })));

    await expect(notifyAdminTelegram({
      type: "withdrawal",
      userId: 9,
      amount: 42,
      method: "private payout details",
    })).resolves.toBeUndefined();

    expect(mocks.deliveryUpdates).toHaveLength(1);
    expect(mocks.deliveryUpdates[0]).toMatchObject({
      lastFailureReason: "delivery_rejected",
    });
    expect(mocks.deliveryUpdates[0]).toHaveProperty("lastFailedDeliveryAt");
    expect(JSON.stringify(mocks.deliveryUpdates[0])).not.toContain("Private user name");
    expect(JSON.stringify(mocks.deliveryUpdates[0])).not.toContain("private payout details");
  });
});

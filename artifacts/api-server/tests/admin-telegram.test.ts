import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyAdminTelegram } from "../src/lib/admin-telegram";

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  warn: vi.fn(),
  usersTable: { id: "users.id", name: "users.name" },
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select },
  usersTable: mocks.usersTable,
}));

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
}));

vi.mock("../src/lib/logger", () => ({
  logger: { warn: mocks.warn },
}));

function setUserName(name: string) {
  const query = {
    from: vi.fn(() => query),
    where: vi.fn(async () => [{ name }]),
  };
  mocks.select.mockReturnValue(query);
}

afterEach(() => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("admin Telegram notifications", () => {
  it("sends signup, confirmed top-up, and withdrawal-request summaries", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    process.env.TELEGRAM_CHAT_ID = "12345";
    setUserName("Maya\nInjected text");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await notifyAdminTelegram({ type: "signup", userId: 9 });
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
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sent[0]).toMatchObject({
      chat_id: "12345",
      text: "New user signup\nName: Maya Injected text\nUser ID: 9",
    });
    expect(sent[1].text).toContain("Wallet top-up confirmed\nName: Maya Injected text");
    expect(sent[1].text).toContain("Amount: $4.50\nMethod: M-Pesa Express");
    expect(sent[2].text).toContain("Withdrawal requested\nName: Maya Injected text");
    expect(sent[2].text).toContain("Amount: $2.00\nMethod: mpesa");
    expect(sent.some((message) => /accountDetails|phone|password/i.test(message.text))).toBe(false);
  });

  it("skips delivery when Telegram is not configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(notifyAdminTelegram({ type: "signup", userId: 9 })).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("retries one failed send and never throws into the user action", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    process.env.TELEGRAM_CHAT_ID = "12345";
    setUserName("Maya");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ ok: false }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(notifyAdminTelegram({ type: "signup", userId: 9 })).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.warn).not.toHaveBeenCalled();
  });
});

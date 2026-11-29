import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminTelegramRouter from "../src/routes/admin-telegram";
import { encryptTelegramBotToken } from "../src/lib/admin-telegram";

const nativeFetch = globalThis.fetch;

const mocks = vi.hoisted(() => ({
  settingsRow: null as Record<string, any> | null,
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  usersTable: { id: "users.id" },
  settingsTable: { id: "admin_telegram_settings.id" },
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: mocks.select,
    insert: mocks.insert,
    update: mocks.update,
    delete: mocks.delete,
  },
  usersTable: mocks.usersTable,
  adminTelegramSettingsTable: mocks.settingsTable,
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  gt: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  isNotNull: vi.fn((column: unknown) => ({ isNotNull: column })),
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAdmin: (req: Record<string, any>, _res: unknown, next: () => void) => {
    req.userId = 88;
    req.isAdmin = true;
    next();
  },
}));

function queryFor(results: unknown[]) {
  let query: Record<string, any>;
  query = {
    from: vi.fn(() => query),
    where: vi.fn(async () => results),
  };
  return query;
}

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: vi.fn(), warn: vi.fn() } });
    next();
  });
  app.use("/api", adminTelegramRouter);
  return app;
}

async function request(
  app: Express,
  path: string,
  options: { method?: string; body?: unknown } = {},
) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await nativeFetch(`http://127.0.0.1:${address.port}/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body === undefined ? {} : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

const testToken = "987654321:FakeTelegramTokenForTestsOnly_0123456789";

function telegramFetch(
  updates: unknown[] = [],
) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/getMe")) {
      return new Response(JSON.stringify({ ok: true, result: { username: "LipwaTestBot" } }), { status: 200 });
    }
    if (url.endsWith("/getUpdates")) {
      return new Response(JSON.stringify({ ok: true, result: updates }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  });
}

beforeEach(() => {
  process.env.SESSION_SECRET = "test-session-secret";
  delete process.env.TELEGRAM_BOT_TOKEN;
  mocks.settingsRow = null;
  mocks.select.mockImplementation(() => queryFor(mocks.settingsRow ? [mocks.settingsRow] : []));
  mocks.insert.mockImplementation(() => {
    let values: Record<string, unknown>;
    const insertQuery = {
      values(input: Record<string, unknown>) {
        values = input;
        return insertQuery;
      },
      onConflictDoUpdate({ set }: { set: Record<string, unknown> }) {
        mocks.settingsRow = { ...values, ...set };
        return Promise.resolve();
      },
    };
    return insertQuery;
  });
  mocks.update.mockImplementation(() => ({
    set: (values: Record<string, unknown>) => ({
      where: () => {
        if (mocks.settingsRow) mocks.settingsRow = { ...mocks.settingsRow, ...values };
        const query = {
          returning: async () => mocks.settingsRow ? [{ id: 1 }] : [],
          then: (resolve: (value: undefined) => unknown, reject?: (reason: unknown) => unknown) =>
            Promise.resolve(undefined).then(resolve, reject),
        };
        return query;
      },
    }),
  }));
  mocks.delete.mockImplementation(() => ({
    where: async () => {
      mocks.settingsRow = null;
    },
  }));
});

afterEach(() => {
  delete process.env.SESSION_SECRET;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("admin Telegram setup routes", () => {
  it("validates and encrypts the bot token without returning it", async () => {
    vi.stubGlobal("fetch", telegramFetch());

    const response = await request(createApp(), "/admin/telegram/configure", {
      method: "POST",
      body: { botToken: testToken },
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      configured: true,
      botName: "LipwaTestBot",
      chatConnected: false,
      serverTokenAvailable: false,
    });
    expect(JSON.stringify(body)).not.toContain(testToken);
    expect(mocks.settingsRow?.encryptedBotToken).not.toBe(testToken);
    expect(mocks.settingsRow?.chatId).toBeNull();
  });

  it("connects only the private chat that used the one-time link", async () => {
    vi.stubGlobal("fetch", telegramFetch());
    const app = createApp();

    await request(app, "/admin/telegram/configure", {
      method: "POST",
      body: { botToken: testToken },
    });
    const linkResponse = await request(app, "/admin/telegram/private-link", { method: "POST", body: {} });
    const link = await linkResponse.json();
    const challenge = new URL(link.deepLink).searchParams.get("start");
    expect(challenge).toBeTruthy();

    vi.stubGlobal("fetch", telegramFetch([
      {
        update_id: 1,
        message: {
          text: `/start ${challenge}`,
          chat: { id: -100445566, type: "supergroup" },
        },
      },
      {
        update_id: 2,
        message: {
          text: `/start ${challenge}`,
          chat: { id: 77112233, type: "private" },
        },
      },
    ]));

    const connectResponse = await request(app, "/admin/telegram/connect-private-chat", {
      method: "POST",
      body: {},
    });
    const status = await connectResponse.json();

    expect(connectResponse.status).toBe(200);
    expect(status).toMatchObject({
      configured: true,
      botName: "LipwaTestBot",
      chatConnected: true,
    });
    expect(mocks.settingsRow?.chatId).toBe("77112233");
  });

  it("rejects an expired link without changing the configured alert chat", async () => {
    vi.stubGlobal("fetch", telegramFetch());
    const app = createApp();
    await request(app, "/admin/telegram/configure", {
      method: "POST",
      body: { botToken: testToken },
    });
    mocks.settingsRow!.chatId = "existing-private-chat";

    await request(app, "/admin/telegram/private-link", { method: "POST", body: {} });
    mocks.settingsRow!.pendingStartExpiresAt = new Date(Date.now() - 1);

    const response = await request(app, "/admin/telegram/connect-private-chat", {
      method: "POST",
      body: {},
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/link expired/i);
    expect(body.error).toMatch(/new link/i);
    expect(mocks.settingsRow?.chatId).toBe("existing-private-chat");
  });

  it("rejects replaying a consumed link for a different private chat", async () => {
    vi.stubGlobal("fetch", telegramFetch());
    const app = createApp();
    await request(app, "/admin/telegram/configure", {
      method: "POST",
      body: { botToken: testToken },
    });
    mocks.settingsRow!.chatId = "existing-private-chat";

    const linkResponse = await request(app, "/admin/telegram/private-link", { method: "POST", body: {} });
    const link = await linkResponse.json();
    const challenge = new URL(link.deepLink).searchParams.get("start");
    expect(challenge).toBeTruthy();

    vi.stubGlobal("fetch", telegramFetch([{
      update_id: 1,
      message: {
        text: `/start ${challenge}`,
        chat: { id: 77112233, type: "private" },
      },
    }]));
    const firstResponse = await request(app, "/admin/telegram/connect-private-chat", {
      method: "POST",
      body: {},
    });
    expect(firstResponse.status).toBe(200);
    expect(mocks.settingsRow?.chatId).toBe("77112233");

    vi.stubGlobal("fetch", telegramFetch([{
      update_id: 2,
      message: {
        text: `/start ${challenge}`,
        chat: { id: 99887766, type: "private" },
      },
    }]));
    const replayResponse = await request(app, "/admin/telegram/connect-private-chat", {
      method: "POST",
      body: {},
    });
    const body = await replayResponse.json();

    expect(replayResponse.status).toBe(409);
    expect(body.error).toMatch(/no longer active/i);
    expect(body.error).toMatch(/new link/i);
    expect(mocks.settingsRow?.chatId).toBe("77112233");
  });

  it("rejects group and channel updates without changing the configured alert chat", async () => {
    vi.stubGlobal("fetch", telegramFetch());
    const app = createApp();
    await request(app, "/admin/telegram/configure", {
      method: "POST",
      body: { botToken: testToken },
    });
    mocks.settingsRow!.chatId = "existing-private-chat";

    const linkResponse = await request(app, "/admin/telegram/private-link", { method: "POST", body: {} });
    const link = await linkResponse.json();
    const challenge = new URL(link.deepLink).searchParams.get("start");

    vi.stubGlobal("fetch", telegramFetch([
      {
        update_id: 3,
        message: {
          text: `/start ${challenge}`,
          chat: { id: -100445566, type: "supergroup" },
        },
      },
      {
        update_id: 4,
        message: {
          text: `/start ${challenge}`,
          chat: { id: -100778899, type: "channel" },
        },
      },
    ]));
    const response = await request(app, "/admin/telegram/connect-private-chat", {
      method: "POST",
      body: {},
    });

    expect(response.status).toBe(409);
    expect(mocks.settingsRow?.chatId).toBe("existing-private-chat");
  });

  it("returns failed test delivery health immediately without exposing private data", async () => {
    mocks.settingsRow = {
      id: 1,
      encryptedBotToken: encryptTelegramBotToken(testToken),
      botUsername: "LipwaTestBot",
      chatId: "private-chat-id",
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      ok: false,
      error_code: 401,
      description: "Unauthorized",
    }), { status: 401 })));

    const response = await request(createApp(), "/admin/telegram/test", {
      method: "POST",
      body: {},
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      sent: false,
      lastFailureReason: "delivery_rejected",
    });
    expect(body.lastFailedDeliveryAt).toEqual(expect.any(String));
    expect(JSON.stringify(body)).not.toContain(testToken);
    expect(JSON.stringify(body)).not.toContain("private-chat-id");
    expect(JSON.stringify(body)).not.toContain("Unauthorized");
  });
});

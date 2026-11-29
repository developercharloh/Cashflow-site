import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import notificationsRouter from "../src/routes/notifications";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  transaction: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  and: vi.fn((...conditions: unknown[]) => ({ and: conditions })),
  or: vi.fn((...conditions: unknown[]) => ({ or: conditions })),
  desc: vi.fn((column: unknown) => ({ desc: column })),
  notificationsTable: {
    id: "notifications.id",
    userId: "notifications.user_id",
    type: "notifications.type",
    title: "notifications.title",
    message: "notifications.message",
    isRead: "notifications.is_read",
    isGlobal: "notifications.is_global",
    createdAt: "notifications.created_at",
  },
  notificationReadsTable: {
    userId: "notification_reads.user_id",
    notificationId: "notification_reads.notification_id",
  },
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: mocks.select,
    transaction: mocks.transaction,
    update: mocks.update,
    insert: mocks.insert,
  },
  notificationsTable: mocks.notificationsTable,
  notificationReadsTable: mocks.notificationReadsTable,
}));

vi.mock("drizzle-orm", () => ({
  and: mocks.and,
  desc: mocks.desc,
  eq: mocks.eq,
  or: mocks.or,
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAuth: (req: { headers: Record<string, string | undefined>; userId?: number }, res: express.Response, next: () => void) => {
    if (!req.headers.authorization) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    req.userId = 7;
    next();
  },
}));

function queryFor(results: unknown[]) {
  let query: Record<string, any>;
  query = {
    from: vi.fn(() => query),
    leftJoin: vi.fn(() => query),
    where: vi.fn(() => query),
    orderBy: vi.fn(() => query),
    limit: vi.fn(() => query),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(results).then(resolve, reject),
  };
  return query;
}

function createWriteQuery(onWhere?: () => void) {
  const query = {
    set: vi.fn(() => query),
    values: vi.fn(() => query),
    where: vi.fn(async () => {
      onWhere?.();
      return undefined;
    }),
    onConflictDoNothing: vi.fn(async () => undefined),
  };
  return query;
}

function createTransactionDb() {
  return {
    select: vi.fn(() => queryFor(mocks.selectResults.shift() ?? [])),
    update: vi.fn(() => createWriteQuery()),
    insert: vi.fn(() => createWriteQuery()),
  };
}

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: vi.fn() } });
    next();
  });
  app.use("/api", notificationsRouter);
  return app;
}

async function request(
  app: Express,
  url: string,
  options: { method?: string; authenticated?: boolean } = {},
) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await fetch(`http://127.0.0.1:${address.port}${url}`, {
      method: options.method ?? "GET",
      headers: options.authenticated === false ? {} : { Authorization: "Bearer test-user" },
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function notification(overrides: Record<string, unknown> = {}) {
  return {
    id: 12,
    userId: null,
    type: "announcement",
    title: "Platform update",
    message: "New information is available.",
    isRead: false,
    isGlobal: true,
    createdAt: new Date("2026-11-30T10:00:00.000Z"),
    ...overrides,
  };
}

beforeEach(() => {
  mocks.selectResults.length = 0;
  mocks.eq.mockClear();
  mocks.and.mockClear();
  mocks.or.mockClear();
  mocks.select.mockImplementation(() => queryFor(mocks.selectResults.shift() ?? []));
  mocks.transaction.mockImplementation(async (callback: (tx: ReturnType<typeof createTransactionDb>) => unknown) =>
    callback(createTransactionDb()),
  );
  mocks.update.mockImplementation(() => createWriteQuery());
  mocks.insert.mockImplementation(() => createWriteQuery());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("notification read state", () => {
  it("returns per-user read state for global notifications", async () => {
    mocks.selectResults.push([
      { notification: notification(), readReceiptId: 12 },
      { notification: notification({ id: 13, isGlobal: false, userId: 7 }), readReceiptId: null },
    ]);

    const response = await request(createApp(), "/api/notifications");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual([
      expect.objectContaining({ id: 12, isRead: true }),
      expect.objectContaining({ id: 13, isRead: false }),
    ]);
  });

  it("rejects reading another user's private notification", async () => {
    mocks.selectResults.push([]);

    const response = await request(createApp(), "/api/notifications/22/read", { method: "PATCH" });

    expect(response.status).toBe(404);
    expect(mocks.eq).toHaveBeenCalledWith(mocks.notificationsTable.userId, 7);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("stores a global notification read for only the current user", async () => {
    mocks.selectResults.push([notification()]);
    const tx = createTransactionDb();
    mocks.transaction.mockImplementation(async (callback: (transaction: typeof tx) => unknown) => callback(tx));
    const insertQuery = createWriteQuery();
    tx.insert.mockReturnValue(insertQuery);

    const response = await request(createApp(), "/api/notifications/12/read", { method: "PATCH" });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ id: 12, isRead: true });
    expect(tx.insert).toHaveBeenCalledWith(mocks.notificationReadsTable);
    expect(insertQuery.values).toHaveBeenCalledWith({ userId: 7, notificationId: 12 });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("marks owned and global notifications read without changing another user's data", async () => {
    mocks.selectResults.push([{ id: 12 }, { id: 14 }]);
    const tx = createTransactionDb();
    mocks.transaction.mockImplementation(async (callback: (transaction: typeof tx) => unknown) => callback(tx));
    const readReceipts = createWriteQuery();
    tx.insert.mockReturnValue(readReceipts);

    const response = await request(createApp(), "/api/notifications/read-all", { method: "PATCH" });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.message).toBe("All notifications marked as read");
    expect(tx.update).toHaveBeenCalledWith(mocks.notificationsTable);
    expect(mocks.eq).toHaveBeenCalledWith(mocks.notificationsTable.userId, 7);
    expect(mocks.eq).toHaveBeenCalledWith(mocks.notificationsTable.isGlobal, false);
    expect(tx.insert).toHaveBeenCalledWith(mocks.notificationReadsTable);
    expect(readReceipts.values).toHaveBeenCalledWith([
      { userId: 7, notificationId: 12 },
      { userId: 7, notificationId: 14 },
    ]);
  });

  it("requires a valid authenticated account", async () => {
    const response = await request(createApp(), "/api/notifications", { authenticated: false });

    expect(response.status).toBe(401);
    expect(mocks.select).not.toHaveBeenCalled();
  });
});

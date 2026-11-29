import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import walletRouter from "../src/routes/wallet";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  notifyAdminTelegram: vi.fn(),
  transactionValues: undefined as Record<string, unknown> | undefined,
  notificationValues: undefined as Record<string, unknown> | undefined,
  usersTable: { id: "users.id" },
  transactionsTable: { id: "transactions.id" },
  notificationsTable: { id: "notifications.id" },
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: mocks.select,
    update: mocks.update,
    insert: mocks.insert,
  },
  usersTable: mocks.usersTable,
  transactionsTable: mocks.transactionsTable,
  notificationsTable: mocks.notificationsTable,
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  desc: vi.fn((column: unknown) => ({ desc: column })),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  lt: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values })),
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAuth: (req: { userId?: number }, _res: unknown, next: () => void) => {
    req.userId = 7;
    next();
  },
}));

vi.mock("../src/lib/admin-telegram", () => ({
  notifyAdminTelegram: mocks.notifyAdminTelegram,
}));

function queryFor(results: unknown[]) {
  let query: Record<string, any>;
  query = {
    from: vi.fn(() => query),
    where: vi.fn(() => query),
    then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(results).then(resolve, reject),
  };
  return query;
}

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: vi.fn() } });
    next();
  });
  app.use("/api", walletRouter);
  return app;
}

async function request(app: Express, url: string, body: unknown) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await fetch(`http://127.0.0.1:${address.port}${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

beforeEach(() => {
  const user = {
    id: 7,
    kycStatus: "approved",
    balance: 10,
    pendingEarnings: 0,
    totalWithdrawn: 0,
  };
  const transaction = {
    id: 81,
    userId: 7,
    type: "withdrawal",
    amount: 2,
    status: "pending",
    description: "Withdrawal request via mpesa",
    method: "mpesa",
    createdAt: new Date("2026-11-30T12:00:00.000Z"),
  };

  mocks.selectResults.length = 0;
  mocks.transactionValues = undefined;
  mocks.notificationValues = undefined;
  mocks.notifyAdminTelegram.mockReset();
  mocks.select.mockImplementation(() => queryFor(mocks.selectResults.shift() ?? [user]));
  mocks.update.mockImplementation(() => {
    const query = {
      set: vi.fn(() => query),
      where: vi.fn(() => query),
      returning: vi.fn(async () => [{ id: 7 }]),
    };
    return query;
  });
  mocks.insert.mockImplementation((table: unknown) => {
    const query = {
      values: vi.fn((values: Record<string, unknown>) => {
        if (table === mocks.transactionsTable) mocks.transactionValues = values;
        if (table === mocks.notificationsTable) mocks.notificationValues = values;
        return query;
      }),
      returning: vi.fn(async () => [transaction]),
      then: (resolve: (value: undefined) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(undefined).then(resolve, reject),
    };
    return query;
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("withdrawal request notifications", () => {
  it("notifies the user and admin after a withdrawal request is accepted", async () => {
    const response = await request(createApp(), "/api/wallet/withdraw", {
      amount: 2,
      method: "mpesa",
      accountDetails: { phone: "+254700000000" },
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ id: 81, type: "withdrawal", amount: 2, status: "pending" });
    expect(mocks.transactionValues).toMatchObject({
      userId: 7,
      type: "withdrawal",
      status: "pending",
    });
    expect(mocks.notificationValues).toMatchObject({
      userId: 7,
      type: "withdrawal",
      title: "Withdrawal Pending",
      message: "Your withdrawal request is pending.",
    });
    expect(mocks.notifyAdminTelegram).toHaveBeenCalledWith({
      type: "withdrawal",
      userId: 7,
      amount: 2,
      method: "mpesa",
    });
  });
});

import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminRouter from "../src/routes/admin";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  notificationValues: [] as Record<string, unknown>[],
  updatedTransaction: undefined as Record<string, unknown> | undefined,
  usersTable: { id: "users.id", name: "users.name" },
  transactionsTable: {
    id: "transactions.id",
    userId: "transactions.user_id",
    type: "transactions.type",
    amount: "transactions.amount",
    status: "transactions.status",
    method: "transactions.method",
    accountDetails: "transactions.account_details",
    rejectionReason: "transactions.rejection_reason",
    createdAt: "transactions.created_at",
  },
  notificationsTable: { id: "notifications.id" },
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select, update: mocks.update, insert: mocks.insert },
  adminAuditLogsTable: {},
  usersTable: mocks.usersTable,
  tasksTable: {},
  transactionsTable: mocks.transactionsTable,
  notificationsTable: mocks.notificationsTable,
  userTasksTable: {},
  taskBidsTable: {},
  taskSubmissionsTable: {},
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  desc: vi.fn((column: unknown) => ({ desc: column })),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  ilike: vi.fn(),
  ne: vi.fn(),
  or: vi.fn(),
  sql: vi.fn(),
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../src/routes/auth", () => ({
  getLevelName: () => "Explorer",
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
  app.use("/api", adminRouter);
  return app;
}

async function request(app: Express, url: string, body?: unknown) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await fetch(`http://127.0.0.1:${address.port}${url}`, {
      method: "PATCH",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function queueWithdrawal(status: "completed" | "rejected") {
  const pending = {
    id: 81,
    userId: 7,
    type: "withdrawal",
    amount: 8,
    status: "pending",
    method: "mpesa",
    accountDetails: "private payout details",
    createdAt: new Date("2026-11-30T12:00:00.000Z"),
  };
  const updated = { ...pending, status };
  mocks.updatedTransaction = updated;
  mocks.selectResults.push(
    [pending],
    [{
      id: 7,
      name: "Maya",
      balance: 0,
      pendingEarnings: 8,
      totalWithdrawn: 8,
    }],
    [{ id: 7, name: "Maya" }],
  );
}

beforeEach(() => {
  mocks.selectResults.length = 0;
  mocks.notificationValues.length = 0;
  mocks.updatedTransaction = undefined;
  mocks.select.mockImplementation(() => queryFor(mocks.selectResults.shift() ?? []));
  mocks.update.mockImplementation((table: unknown) => {
    const query = {
      set: vi.fn(() => query),
      where: vi.fn(() => query),
      returning: vi.fn(async () => table === mocks.transactionsTable && mocks.updatedTransaction
        ? [mocks.updatedTransaction]
        : []),
    };
    return query;
  });
  mocks.insert.mockImplementation((table: unknown) => ({
    values: vi.fn(async (values: Record<string, unknown>) => {
      if (table === mocks.notificationsTable) mocks.notificationValues.push(values);
      return undefined;
    }),
  }));
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("withdrawal outcome notifications", () => {
  it("notifies the user after an admin completes a withdrawal", async () => {
    queueWithdrawal("completed");

    const response = await request(createApp(), "/api/admin/withdrawals/81/approve");

    expect(response.status).toBe(200);
    expect(mocks.notificationValues).toEqual([expect.objectContaining({
      userId: 7,
      type: "withdrawal",
      title: "Withdrawal Completed",
      message: "Your withdrawal of $8.00 is complete.",
    })]);
  });

  it("notifies the user after an admin rejects and refunds a withdrawal", async () => {
    queueWithdrawal("rejected");

    const response = await request(createApp(), "/api/admin/withdrawals/81/reject", {
      reason: "Please verify your payout details",
    });

    expect(response.status).toBe(200);
    expect(mocks.notificationValues).toEqual([expect.objectContaining({
      userId: 7,
      type: "withdrawal",
      title: "Withdrawal Rejected",
      message: "Your withdrawal of $8.00 was rejected. Reason: Please verify your payout details. Funds returned to your balance.",
    })]);
  });
});

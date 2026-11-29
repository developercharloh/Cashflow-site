import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminRouter from "../src/routes/admin";

const nativeFetch = globalThis.fetch;

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  usersTable: {
    id: "users.id",
    name: "users.name",
  },
  transactionsTable: {
    id: "transactions.id",
    userId: "transactions.userId",
    type: "transactions.type",
    amount: "transactions.amount",
    status: "transactions.status",
    method: "transactions.method",
    description: "transactions.description",
    createdAt: "transactions.createdAt",
  },
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select },
  adminAuditLogsTable: {},
  usersTable: mocks.usersTable,
  tasksTable: {},
  transactionsTable: mocks.transactionsTable,
  notificationsTable: {},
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
    leftJoin: vi.fn(() => query),
    where: vi.fn(() => query),
    orderBy: vi.fn(() => query),
    limit: vi.fn(async () => results),
  };
  return query;
}

function createApp(): Express {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: vi.fn() } });
    next();
  });
  app.use("/api", adminRouter);
  return app;
}

beforeEach(() => {
  mocks.selectResults.length = 0;
  mocks.select.mockImplementation(() => queryFor(mocks.selectResults.shift() ?? []));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("admin financial activity", () => {
  it("returns recent deposits and withdrawals with the user's name", async () => {
    mocks.selectResults.push(
      [{
        id: 31,
        userId: 14,
        userName: "Amina Wanjiku",
        type: "deposit",
        amount: 12.5,
        status: "completed",
        method: "mpesa",
        description: "M-Pesa deposit of $12.50",
        createdAt: new Date("2026-11-27T12:00:00.000Z"),
      }],
      [{
        id: 32,
        userId: 15,
        userName: "Brian Otieno",
        type: "withdrawal",
        amount: 8,
        status: "pending",
        method: "mpesa",
        description: "Withdrawal request",
        createdAt: new Date("2026-11-27T13:00:00.000Z"),
      }],
    );
    const server = createApp().listen(0);

    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Test server did not bind.");
      const response = await nativeFetch(`http://127.0.0.1:${address.port}/api/admin/transactions`);
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.deposits).toEqual([expect.objectContaining({
        id: 31,
        userName: "Amina Wanjiku",
        amount: 12.5,
        status: "completed",
        createdAt: "2026-11-27T12:00:00.000Z",
      })]);
      expect(body.withdrawals).toEqual([expect.objectContaining({
        id: 32,
        userName: "Brian Otieno",
        amount: 8,
        status: "pending",
        createdAt: "2026-11-27T13:00:00.000Z",
      })]);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });
});

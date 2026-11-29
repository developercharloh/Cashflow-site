import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import taskBidsRouter from "../src/routes/task-bids";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  transaction: vi.fn(),
  notificationValues: [] as Record<string, unknown>[],
  notificationsTable: { id: "notifications.id" },
  taskBidsTable: { id: "task_bids.id" },
  tasksTable: { id: "tasks.id" },
  taskSubmissionsTable: { id: "task_submissions.id" },
  usersTable: { id: "users.id" },
  userTasksTable: { id: "user_tasks.id" },
}));

vi.mock("@workspace/db", () => ({
  db: { transaction: mocks.transaction },
  adminAuditLogsTable: {},
  notificationsTable: mocks.notificationsTable,
  taskBidsTable: mocks.taskBidsTable,
  taskSubmissionsTable: mocks.taskSubmissionsTable,
  tasksTable: mocks.tasksTable,
  userTasksTable: mocks.userTasksTable,
  usersTable: mocks.usersTable,
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  desc: vi.fn((column: unknown) => ({ desc: column })),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  lte: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  or: vi.fn((...conditions: unknown[]) => conditions),
  sql: vi.fn(),
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAdmin: (req: { userId?: number }, _res: unknown, next: () => void) => {
    req.userId = 1;
    next();
  },
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

function queryFor(results: unknown[]) {
  let query: Record<string, any>;
  query = {
    from: vi.fn(() => query),
    where: vi.fn(() => query),
    for: vi.fn(() => query),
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
  app.use("/api", taskBidsRouter);
  return app;
}

async function request(app: Express, url: string, body: unknown) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await fetch(`http://127.0.0.1:${address.port}${url}`, {
      method: "PATCH",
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
  mocks.selectResults.length = 0;
  mocks.notificationValues.length = 0;
  const bidAt = new Date("2026-11-30T10:00:00.000Z");
  const deadlineAt = new Date("2026-12-02T10:00:00.000Z");
  const bid = { id: 4, taskId: 9, userId: 7, status: "pending", bidAt, deadlineAt: null, reviewNote: null };
  const task = {
    id: 9,
    title: "Transcribe a short interview",
    category: "transcription",
    reward: 5,
    deadlineHours: 48,
    isActive: true,
    taskType: "written",
    maxCompletions: 2,
    fundingBudget: 50,
  };
  const assignedBid = { ...bid, status: "assigned", deadlineAt, reviewNote: "Assigned" };
  mocks.selectResults.push(
    [bid],
    [task],
    [],
    [],
    [{ name: "Maya", email: "maya@example.invalid" }],
    [],
    [],
  );
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => {
    let selectIndex = 0;
    const tx = {
      select: vi.fn(() => queryFor(mocks.selectResults[selectIndex++] ?? [])),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn(async (values: Record<string, unknown> | Record<string, unknown>[]) => {
          if (table === mocks.notificationsTable) {
            mocks.notificationValues.push(...(Array.isArray(values) ? values : [values]));
          }
          return undefined;
        }),
      })),
      update: vi.fn(() => {
        const query = {
          set: vi.fn(() => query),
          where: vi.fn(() => query),
          returning: vi.fn(async () => [assignedBid]),
        };
        return query;
      }),
    };
    return callback(tx);
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("task assignment notifications", () => {
  it("notifies the selected worker when a funded task is assigned", async () => {
    const response = await request(createApp(), "/api/admin/task-bids/4/review", { decision: "assign" });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ id: 4, userId: 7, status: "assigned" });
    expect(mocks.notificationValues).toEqual([expect.objectContaining({
      userId: 7,
      type: "task_assigned",
      title: "Task assigned to you",
      message: "Your bid for \"Transcribe a short interview\" was selected. Submit your work within 48 hours.",
    })]);
  });
});

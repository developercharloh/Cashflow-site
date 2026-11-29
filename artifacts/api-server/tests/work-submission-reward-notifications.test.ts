import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import workSubmissionsRouter from "../src/routes/work-submissions";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  transaction: vi.fn(),
  notificationValues: [] as Record<string, unknown>[],
  notificationsTable: { id: "notifications.id" },
  taskSubmissionsTable: { id: "task_submissions.id" },
  tasksTable: { id: "tasks.id" },
  usersTable: { id: "users.id" },
}));

vi.mock("@workspace/db", () => ({
  db: { transaction: mocks.transaction },
  adminAuditLogsTable: {},
  notificationsTable: mocks.notificationsTable,
  taskBidsTable: {},
  taskSubmissionsTable: mocks.taskSubmissionsTable,
  tasksTable: mocks.tasksTable,
  transactionsTable: {},
  usersTable: mocks.usersTable,
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  desc: vi.fn((column: unknown) => ({ desc: column })),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  or: vi.fn((...conditions: unknown[]) => conditions),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values })),
}));

vi.mock("@vercel/blob/client", () => ({
  handleUpload: vi.fn(),
}));

vi.mock("../src/lib/taskFileStorage", () => ({
  createTaskUploadUrl: vi.fn(),
  getTaskFileMetadata: vi.fn(),
  streamTaskFile: vi.fn(),
}));

vi.mock("../src/routes/auth", () => ({
  getLevelName: () => "Explorer",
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
  app.use("/api", workSubmissionsRouter);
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
  const submittedAt = new Date("2026-11-29T12:00:00.000Z");
  const submission = {
    id: 21,
    taskId: 9,
    userId: 7,
    bidId: null,
    status: "submitted",
    textSubmission: "Completed transcript",
    attachmentName: null,
    attachmentPath: null,
    reviewNote: null,
    submittedAt,
  };
  const task = {
    id: 9,
    title: "Transcribe a short interview",
    reward: 2.5,
    maxCompletions: 10,
    fundingBudget: 100,
    completionCount: 0,
    description: "Transcribe the interview.",
    instructions: "Use accurate punctuation.",
    assetUrl: null,
    reviewGuide: "Check the transcript for accuracy.",
  };
  const user = {
    id: 7,
    name: "Maya",
    email: "maya@example.invalid",
    totalEarned: 0,
    level: 1,
  };
  const updatedSubmission = { ...submission, status: "approved", reviewNote: "Good work." };
  mocks.selectResults.push([submission], [task], [user], []);
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => {
    let selectIndex = 0;
    const tx = {
      select: vi.fn(() => queryFor(mocks.selectResults[selectIndex++] ?? [])),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn(async (values: Record<string, unknown>) => {
          if (table === mocks.notificationsTable) mocks.notificationValues.push(values);
          return undefined;
        }),
      })),
      update: vi.fn((table: unknown) => {
        const query = {
          set: vi.fn(() => query),
          where: vi.fn(() => query),
          returning: vi.fn(async () => table === mocks.taskSubmissionsTable ? [updatedSubmission] : []),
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

describe("task reward notifications", () => {
  it("notifies the worker when an approved task reward reaches their wallet", async () => {
    const response = await request(createApp(), "/api/admin/task-submissions/21/review", {
      decision: "approved",
      note: "Good work.",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ id: 21, userId: 7, status: "approved", reward: 2.5 });
    expect(mocks.notificationValues).toEqual([expect.objectContaining({
      userId: 7,
      type: "task_review",
      title: "Task work approved",
      message: 'Your submission for "Transcribe a short interview" was approved. $2.50 has been added to your wallet.',
    })]);
  });
});

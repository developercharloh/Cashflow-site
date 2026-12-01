import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  update: vi.fn(),
  usersTable: {
    id: "users.id",
    isAdmin: "users.isAdmin",
    welcomeQuizCompleted: "users.welcomeQuizCompleted",
    welcomeQuizClaimed: "users.welcomeQuizClaimed",
    balance: "users.balance",
    totalEarned: "users.totalEarned",
    totalBonusEarnings: "users.totalBonusEarnings",
  },
}));

vi.mock("@workspace/db", () => ({
  db: { select: mocks.select, update: mocks.update },
  usersTable: mocks.usersTable,
  notificationsTable: {},
  transactionsTable: {},
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => conditions),
  eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
  sql: vi.fn(),
}));

vi.mock("../src/middlewares/requireAuth", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = 42;
    req.isAdmin = false;
    next();
  },
}));

import quizRouter from "../src/routes/quiz";

const nativeFetch = globalThis.fetch;
let selectedUser: Record<string, unknown> | null;

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: vi.fn() } });
    next();
  });
  app.use("/api", quizRouter);
  return app;
}

async function requestOffer() {
  const server = createApp().listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await nativeFetch(`http://127.0.0.1:${address.port}/api/quiz/offer-seen`, {
      method: "POST",
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

beforeEach(() => {
  selectedUser = null;
  mocks.select.mockImplementation(() => {
    let query: Record<string, any>;
    query = {
      from: vi.fn(() => query),
      where: vi.fn(async () => selectedUser ? [selectedUser] : []),
    };
    return query;
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("welcome quiz invitation eligibility", () => {
  it("shows the offer again even if the user dismissed it before", async () => {
    selectedUser = {
      isAdmin: false,
      completed: false,
      claimed: false,
      welcomeQuizOfferSeen: true,
    };

    const response = await requestOffer();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ showOffer: true });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("allows admin accounts to receive the user-app quiz offer", async () => {
    selectedUser = { isAdmin: true, completed: false, claimed: false };

    const response = await requestOffer();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ showOffer: true });
  });

  it.each([
    { completed: true, claimed: false },
    { completed: false, claimed: true },
  ])("does not show the offer for completed or claimed accounts: $completed/$claimed", async (user) => {
    selectedUser = user;

    const response = await requestOffer();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ showOffer: false });
  });
});

import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import { get, head } from "@vercel/blob";
import { handleUpload } from "@vercel/blob/client";
import { verifyToken } from "../src/lib/auth";
import supportRouter from "../src/routes/support";

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  select: vi.fn(),
  transaction: vi.fn(),
  head: vi.fn(),
  get: vi.fn(),
  handleUpload: vi.fn(),
  and: vi.fn(),
  inArray: vi.fn(),
  ilike: vi.fn(),
  or: vi.fn(),
  insertedMessage: undefined as unknown,
  logError: vi.fn(),
  notifyAdminTelegram: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: {
    select: mocks.select,
    transaction: mocks.transaction,
  },
  supportMessagesTable: {
    id: "support_messages.id",
    threadId: "support_messages.threadId",
    imagePaths: "support_messages.imagePaths",
  },
  supportThreadsTable: {
    id: "support_threads.id",
    userId: "support_threads.userId",
    status: "support_threads.status",
    updatedAt: "support_threads.updatedAt",
  },
  usersTable: { id: "users.id", uid: "users.uid", name: "users.name", email: "users.email" },
}));

vi.mock("drizzle-orm", () => ({
  and: mocks.and,
  asc: vi.fn(),
  desc: vi.fn(),
  eq: vi.fn(),
  ilike: mocks.ilike,
  inArray: mocks.inArray,
  or: mocks.or,
}));

vi.mock("@vercel/blob", () => ({ get: mocks.get, head: mocks.head }));
vi.mock("@vercel/blob/client", () => ({ handleUpload: mocks.handleUpload }));
vi.mock("../src/lib/auth", () => ({
  verifyToken: vi.fn((token: string) => {
    if (token === "worker") return { userId: 7, isAdmin: false };
    if (token === "other") return { userId: 8, isAdmin: false };
    if (token === "admin") return { userId: 1, isAdmin: true };
    return null;
  }),
}));
vi.mock("../src/lib/admin-telegram", () => ({
  notifyAdminTelegram: mocks.notifyAdminTelegram,
}));

const thread = {
  id: 12,
  userId: 7,
  status: "open",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const message = {
  id: 42,
  threadId: thread.id,
  authorType: "worker",
  authorUserId: thread.userId,
  body: "",
  imagePaths: ["/objects/uploads/support/7/photo.jpg"],
  createdAt: new Date("2026-01-01T00:01:00.000Z"),
};

function userRecord(id: number, isAdmin = false) {
  return { id, isAdmin, isBanned: false };
}

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: mocks.logError } });
    next();
  });
  app.use("/api", supportRouter);
  return app;
}

async function request(
  app: Express,
  url: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const server = app.listen(0);
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    return await fetch(`http://127.0.0.1:${address.port}${url}`, {
      method: options.method ?? "GET",
      headers: {
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function queueSelectResults(...results: unknown[][]) {
  mocks.selectResults.push(...results);
}

beforeEach(() => {
  mocks.selectResults.length = 0;
  mocks.insertedMessage = undefined;
  mocks.notifyAdminTelegram.mockReset();
  mocks.select.mockImplementation(() => {
    const result = mocks.selectResults.shift() ?? [];
    let query: Record<string, unknown> & { then: Promise<unknown>["then"] };
    query = {
      from: vi.fn(() => query),
      innerJoin: vi.fn(() => query),
      where: vi.fn(() => query),
      orderBy: vi.fn(() => query),
      limit: vi.fn(() => Promise.resolve(result)),
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    };
    return query;
  });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
    callback({
      insert: vi.fn(() => ({
        values: vi.fn(async (values: unknown) => { mocks.insertedMessage = values; }),
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({ where: vi.fn(async () => undefined) })),
      })),
    }),
  );
  mocks.head.mockReset();
  mocks.and.mockReset();
  mocks.inArray.mockReset();
  mocks.ilike.mockReset();
  mocks.or.mockReset();
  mocks.and.mockImplementation((...conditions: unknown[]) => ({ type: "and", conditions }));
  mocks.inArray.mockImplementation((...args: unknown[]) => ({ type: "inArray", args }));
  mocks.ilike.mockImplementation((field: unknown, pattern: string) => ({ type: "ilike", field, pattern }));
  mocks.or.mockImplementation((...conditions: unknown[]) => ({ type: "or", conditions }));
  mocks.head.mockResolvedValue({ size: 1024, contentType: "image/jpeg" });
  mocks.get.mockReset();
  mocks.get.mockImplementation(async () => ({
    statusCode: 200,
    blob: { contentType: "image/jpeg", size: 2 },
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.close();
      },
    }),
  }));
  mocks.logError.mockReset();
  vi.mocked(verifyToken).mockImplementation((token: string) => {
    if (token === "worker") return { userId: 7, isAdmin: false };
    if (token === "other") return { userId: 8, isAdmin: false };
    if (token === "admin") return { userId: 1, isAdmin: true };
    return null;
  });
  vi.mocked(handleUpload).mockImplementation(async ({ body, onBeforeGenerateToken }) => {
    const payload = body as unknown as { pathname: string; clientPayload: string };
    await onBeforeGenerateToken(payload.pathname, payload.clientPayload, false);
    return { type: "blob.generate-client-token", clientToken: "test-client-token" };
  });
  process.env.BLOB_READ_WRITE_TOKEN = "test-blob-token";
});

afterEach(() => {
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

describe("private support image uploads", () => {
  it("issues upload tokens only for valid images under the signed-in user's path", async () => {
    queueSelectResults([userRecord(7)]);
    const response = await request(createApp(), "/api/support/upload-url", {
      method: "POST",
      token: "worker",
      body: {
        type: "blob.generate-client-token",
        pathname: "uploads/support/7/photo.jpg",
        clientPayload: JSON.stringify({ name: "photo.jpg", contentType: "image/jpeg", size: 1024 }),
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ clientToken: "test-client-token" });
  });

  it("rejects upload tokens for another user's path or unsupported types", async () => {
    queueSelectResults([userRecord(7)], [userRecord(7)], [userRecord(7)]);
    const app = createApp();
    const foreignPath = await request(app, "/api/support/upload-url", {
      method: "POST",
      token: "worker",
      body: {
        type: "blob.generate-client-token",
        pathname: "uploads/support/8/photo.jpg",
        clientPayload: JSON.stringify({ name: "photo.jpg", contentType: "image/jpeg", size: 1024 }),
      },
    });
    const unsupportedType = await request(app, "/api/support/upload-url", {
      method: "POST",
      token: "worker",
      body: {
        type: "blob.generate-client-token",
        pathname: "uploads/support/7/photo.svg",
        clientPayload: JSON.stringify({ name: "photo.svg", contentType: "image/svg+xml", size: 1024 }),
      },
    });
    const oversized = await request(app, "/api/support/upload-url", {
      method: "POST",
      token: "worker",
      body: {
        type: "blob.generate-client-token",
        pathname: "uploads/support/7/large.jpg",
        clientPayload: JSON.stringify({ name: "large.jpg", contentType: "image/jpeg", size: 6 * 1024 * 1024 }),
      },
    });

    expect(foreignPath.status).toBe(400);
    expect(unsupportedType.status).toBe(400);
    expect(oversized.status).toBe(400);
  });

  it("accepts an image-only message and stores its verified private path", async () => {
    queueSelectResults([userRecord(7)], [thread], [thread], [{ ...message, imagePaths: ["/objects/uploads/support/7/photo.jpg"] }]);
    const response = await request(createApp(), "/api/support/thread/messages", {
      method: "POST",
      token: "worker",
      body: { imagePaths: ["/objects/uploads/support/7/photo.jpg"] },
    });
    const result = await response.json() as { messages: Array<{ body: string; images: Array<{ index: number }> }> };

    expect(response.status).toBe(201);
    expect(mocks.head).toHaveBeenCalledWith("uploads/support/7/photo.jpg");
    expect(mocks.insertedMessage).toMatchObject({
      threadId: thread.id,
      authorUserId: thread.userId,
      body: "",
      imagePaths: ["/objects/uploads/support/7/photo.jpg"],
    });
    expect(result.messages[0]).toMatchObject({ body: "", images: [{ index: 0 }] });
  });

  it("continues to accept existing text-only support messages", async () => {
    queueSelectResults(
      [userRecord(7)],
      [thread],
      [thread],
      [{ ...message, body: "I need help", imagePaths: [] }],
    );
    const response = await request(createApp(), "/api/support/thread/messages", {
      method: "POST",
      token: "worker",
      body: { body: "I need help" },
    });
    const result = await response.json() as { messages: Array<{ body: string; images: unknown[] }> };

    expect(response.status).toBe(201);
    expect(mocks.head).not.toHaveBeenCalled();
    expect(result.messages[0]).toMatchObject({ body: "I need help", images: [] });
    expect(mocks.notifyAdminTelegram).toHaveBeenCalledTimes(1);
    expect(mocks.notifyAdminTelegram).toHaveBeenCalledWith({
      type: "support_message",
      userId: 7,
      body: "I need help",
      hasImage: false,
    });
  });

  it("sends one admin alert for an image-only message without including its image path", async () => {
    queueSelectResults(
      [userRecord(7)],
      [thread],
      [thread],
      [{ ...message, body: "", imagePaths: ["/objects/uploads/support/7/photo.jpg"] }],
    );
    const response = await request(createApp(), "/api/support/thread/messages", {
      method: "POST",
      token: "worker",
      body: { imagePaths: ["/objects/uploads/support/7/photo.jpg"] },
    });

    expect(response.status).toBe(201);
    expect(mocks.notifyAdminTelegram).toHaveBeenCalledTimes(1);
    expect(mocks.notifyAdminTelegram).toHaveBeenCalledWith({
      type: "support_message",
      userId: 7,
      body: "",
      hasImage: true,
    });
    expect(JSON.stringify(mocks.notifyAdminTelegram.mock.calls)).not.toContain("/objects/");
  });

  it("rejects a message with an attachment path belonging to another user", async () => {
    queueSelectResults([userRecord(7)]);
    const response = await request(createApp(), "/api/support/thread/messages", {
      method: "POST",
      token: "worker",
      body: { imagePaths: ["/objects/uploads/support/8/photo.jpg"] },
    });

    expect(response.status).toBe(400);
    expect(mocks.head).not.toHaveBeenCalled();
  });

  it("keeps worker names visible and labels image-only previews in the admin list", async () => {
    queueSelectResults(
      [userRecord(1, true)],
      [{
        thread,
        workerId: 7,
        workerUid: "QZ4KM89P2X",
        workerName: "Charles Worker",
        workerEmail: "worker@example.test",
      }],
      [message],
    );
    const response = await request(createApp(), "/api/admin/support/threads?status=open", { token: "admin" });
    const result = await response.json() as Array<{ workerName: string; workerEmail: string; latestMessage: string }>;

    expect(response.status).toBe(200);
    expect(result[0]).toMatchObject({
      workerName: "Charles Worker",
      workerEmail: "worker@example.test",
      workerUid: "QZ4KM89P2X",
      latestMessage: "📷 Image attachment",
    });
  });

  it("lists open and replied threads as live and returns the worker's full UID", async () => {
    queueSelectResults(
      [userRecord(1, true)],
      [{
        thread: { ...thread, status: "replied" },
        workerId: 7,
        workerUid: "QZ4KM89P2X",
        workerName: "Charles Worker",
        workerEmail: "worker@example.test",
      }],
      [message],
    );

    const response = await request(createApp(), "/api/admin/support/threads?status=active", { token: "admin" });
    const result = await response.json() as Array<{ workerUid: string; status: string }>;

    expect(response.status).toBe(200);
    expect(mocks.inArray).toHaveBeenNthCalledWith(1, "support_threads.status", ["open", "replied"]);
    expect(result[0]).toMatchObject({ workerUid: "QZ4KM89P2X", status: "replied" });
  });

  it("searches live and resolved conversations by partial worker identity", async () => {
    queueSelectResults(
      [userRecord(1, true)],
      [{
        thread: { ...thread, status: "resolved" },
        workerId: 7,
        workerUid: "QZ4KM89P2X",
        workerName: "Charles Worker",
        workerEmail: "worker@example.test",
      }],
      [message],
    );

    const response = await request(
      createApp(),
      "/api/admin/support/threads?status=all&search=%20charles%20",
      { token: "admin" },
    );
    const result = await response.json() as Array<{ status: string; workerUid: string }>;

    expect(response.status).toBe(200);
    expect(mocks.ilike).toHaveBeenNthCalledWith(1, "users.name", "%charles%");
    expect(mocks.ilike).toHaveBeenNthCalledWith(2, "users.email", "%charles%");
    expect(mocks.ilike).toHaveBeenNthCalledWith(3, "users.uid", "%charles%");
    expect(mocks.or).toHaveBeenCalledTimes(1);
    expect(result[0]).toMatchObject({ status: "resolved", workerUid: "QZ4KM89P2X" });
  });

  it("combines identity search with the selected status filter", async () => {
    queueSelectResults([userRecord(1, true)], [], []);
    const response = await request(
      createApp(),
      "/api/admin/support/threads?status=active&search=charles",
      { token: "admin" },
    );

    expect(response.status).toBe(200);
    expect(mocks.and).toHaveBeenCalledTimes(1);
    expect(mocks.inArray).toHaveBeenCalledWith("support_threads.status", ["open", "replied"]);
  });

  it("rejects support searches longer than 120 characters", async () => {
    queueSelectResults([userRecord(1, true)]);
    const response = await request(
      createApp(),
      `/api/admin/support/threads?search=${"a".repeat(121)}`,
      { token: "admin" },
    );

    expect(response.status).toBe(400);
  });

  it("serves a private image to its owner and admins, but not other workers", async () => {
    const app = createApp();
    queueSelectResults([userRecord(7)], [message], [{ userId: 7 }]);
    const ownerResponse = await request(app, "/api/support/messages/42/images/0", { token: "worker" });
    expect(ownerResponse.status).toBe(200);
    expect(ownerResponse.headers.get("cache-control")).toBe("private, no-store");
    expect(ownerResponse.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await ownerResponse.arrayBuffer())).toEqual(new Uint8Array([1, 2]));

    queueSelectResults([userRecord(8)], [message], [{ userId: 7 }]);
    const otherResponse = await request(app, "/api/support/messages/42/images/0", { token: "other" });
    expect(otherResponse.status).toBe(404);

    queueSelectResults([userRecord(1, true)], [message], [{ userId: 7 }]);
    const adminResponse = await request(app, "/api/support/messages/42/images/0", { token: "admin" });
    expect(adminResponse.status).toBe(200);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(mocks.get).toHaveBeenCalledWith("uploads/support/7/photo.jpg", { access: "private", useCache: false });
  });
});

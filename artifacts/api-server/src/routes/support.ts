import { Readable } from "node:stream";
import { Router } from "express";
import { and, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { get, head } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import {
  AdminCreateSupportMessageBody,
  AdminCreateSupportMessageParams,
  AdminGetSupportThreadParams,
  AdminGetSupportThreadResponse,
  AdminListSupportThreadsQueryParams,
  AdminListSupportThreadsResponse,
  AdminResolveSupportThreadParams,
  CreateSupportMessageBody,
  GetSupportThreadResponse,
} from "@workspace/api-zod";
import {
  db,
  supportMessagesTable,
  supportThreadsTable,
  usersTable,
} from "@workspace/db";
import { notifyAdminTelegram } from "../lib/admin-telegram";
import { requireAdmin, requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();
const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_SUPPORT_IMAGES = 4;
const SUPPORT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

function isSafeSupportPath(path: string, userId: number) {
  const prefix = `/objects/uploads/support/${userId}/`;
  const filename = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  return Boolean(filename) && !filename.includes("/") && !filename.includes("..") && path.length <= 500;
}

function serializeMessage(message: typeof supportMessagesTable.$inferSelect) {
  return {
    id: message.id,
    threadId: message.threadId,
    authorType: message.authorType,
    body: message.body,
    images: (message.imagePaths ?? []).map((_, index) => ({ index })),
    createdAt: message.createdAt,
  };
}

async function getWorkerThread(userId: number) {
  const [thread] = await db
    .select()
    .from(supportThreadsTable)
    .where(eq(supportThreadsTable.userId, userId))
    .limit(1);

  if (!thread) {
    return GetSupportThreadResponse.parse({ thread: null, messages: [] });
  }

  const messages = await db
    .select()
    .from(supportMessagesTable)
    .where(eq(supportMessagesTable.threadId, thread.id))
    .orderBy(supportMessagesTable.createdAt, supportMessagesTable.id);

  return GetSupportThreadResponse.parse({
    thread,
    messages: messages.map(serializeMessage),
  });
}

async function getAdminThread(threadId: number) {
  const [row] = await db
    .select({
      thread: supportThreadsTable,
      workerId: usersTable.id,
      workerUid: usersTable.uid,
      workerName: usersTable.name,
      workerEmail: usersTable.email,
    })
    .from(supportThreadsTable)
    .innerJoin(usersTable, eq(supportThreadsTable.userId, usersTable.id))
    .where(eq(supportThreadsTable.id, threadId))
    .limit(1);

  if (!row) return null;

  const messages = await db
    .select()
    .from(supportMessagesTable)
    .where(eq(supportMessagesTable.threadId, threadId))
    .orderBy(supportMessagesTable.createdAt, supportMessagesTable.id);
  const lastMessage = messages.at(-1);

  return AdminGetSupportThreadResponse.parse({
    thread: {
      id: row.thread.id,
      workerId: row.workerId,
      workerUid: row.workerUid,
      workerName: row.workerName,
      workerEmail: row.workerEmail,
      status: row.thread.status,
      latestMessage: lastMessage?.body ||
        ((lastMessage?.imagePaths ?? []).length ? "📷 Image attachment" : ""),
      createdAt: row.thread.createdAt,
      updatedAt: row.thread.updatedAt,
    },
    messages: messages.map(serializeMessage),
  });
}

async function insertMessage(
  threadId: number,
  authorType: "worker" | "admin",
  authorUserId: number,
  body: string,
  status: "open" | "replied",
  imagePaths: string[] = [],
) {
  await db.transaction(async (tx) => {
    await tx.insert(supportMessagesTable).values({
      threadId,
      authorType,
      authorUserId,
      body,
      imagePaths,
    });
    await tx
      .update(supportThreadsTable)
      .set({ status, updatedAt: new Date() })
      .where(eq(supportThreadsTable.id, threadId));
  });
}

router.post("/support/upload-url", (req, res, next) => {
  if (req.body?.type === "blob.upload-completed") {
    next();
    return;
  }
  requireAuth(req as AuthRequest, res, next);
}, async (req: AuthRequest, res): Promise<void> => {
  try {
    if (req.body?.type !== "blob.generate-client-token" &&
        req.body?.type !== "blob.upload-completed") {
      res.status(400).json({ error: "Invalid image upload request." });
      return;
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      res.status(503).json({ error: "Private image storage is not configured." });
      return;
    }

    const result = await handleUpload({
      body: req.body as HandleUploadBody,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const expectedPrefix = `uploads/support/${req.userId}/`;
        const filename = pathname.startsWith(expectedPrefix) ? pathname.slice(expectedPrefix.length) : "";
        const payload = JSON.parse(clientPayload || "{}") as {
          name?: unknown;
          contentType?: unknown;
          size?: unknown;
        };
        if (!filename || filename.includes("/") || filename.includes("..") ||
            typeof payload.name !== "string" || payload.name.trim().length < 1 ||
            payload.name.length > 180 || typeof payload.contentType !== "string" ||
            !SUPPORT_IMAGE_TYPES.has(payload.contentType) || !Number.isInteger(payload.size) ||
            Number(payload.size) < 1 || Number(payload.size) > MAX_SUPPORT_IMAGE_BYTES) {
          throw new Error("Choose a JPG, PNG, or WebP image up to 5 MB.");
        }
        return {
          allowedContentTypes: [payload.contentType],
          maximumSizeInBytes: MAX_SUPPORT_IMAGE_BYTES,
          tokenPayload: JSON.stringify({ userId: req.userId }),
        };
      },
    });
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Could not create private support image upload");
    res.status(400).json({ error: "Could not start the image upload." });
  }
});

router.get("/support/thread", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const response = await getWorkerThread(req.userId!);
  res.json(response);
});

router.post("/support/thread/messages", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const parsed = CreateSupportMessageBody.safeParse(req.body);
  const body = parsed.success ? (parsed.data.body ?? "").trim() : "";
  const imagePaths = parsed.success ? (parsed.data.imagePaths ?? []) : [];
  if (!parsed.success || (!body && imagePaths.length === 0)) {
    res.status(400).json({ error: parsed.success ? "Write a message or attach an image." : parsed.error.message });
    return;
  }
  if (imagePaths.length > MAX_SUPPORT_IMAGES ||
      new Set(imagePaths).size !== imagePaths.length ||
      imagePaths.some((path) => !isSafeSupportPath(path, req.userId!))) {
    res.status(400).json({ error: "One or more support images are invalid." });
    return;
  }

  try {
    for (const objectPath of imagePaths) {
      const metadata = await head(objectPath.slice("/objects/".length));
      if (metadata.size < 1 || metadata.size > MAX_SUPPORT_IMAGE_BYTES ||
          !SUPPORT_IMAGE_TYPES.has(metadata.contentType)) {
        res.status(400).json({ error: "Choose JPG, PNG, or WebP images up to 5 MB each." });
        return;
      }
    }
  } catch {
    res.status(400).json({ error: "One or more support images could not be verified." });
    return;
  }

  const userId = req.userId!;
  let [thread] = await db
    .select()
    .from(supportThreadsTable)
    .where(eq(supportThreadsTable.userId, userId))
    .limit(1);

  if (!thread) {
    [thread] = await db
      .insert(supportThreadsTable)
      .values({ userId, status: "open" })
      .onConflictDoNothing({ target: supportThreadsTable.userId })
      .returning();
    if (!thread) {
      [thread] = await db
        .select()
        .from(supportThreadsTable)
        .where(eq(supportThreadsTable.userId, userId))
        .limit(1);
    }
  }

  if (!thread) {
    res.status(500).json({ error: "Unable to open a support thread." });
    return;
  }

  await insertMessage(thread.id, "worker", userId, body, "open", imagePaths);
  await notifyAdminTelegram({
    type: "support_message",
    userId,
    body,
    hasImage: imagePaths.length > 0,
  });
  res.status(201).json(await getWorkerThread(userId));
});

router.get("/support/messages/:messageId/images/:index", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const messageId = Number(req.params["messageId"]);
    const index = Number(req.params["index"]);
    if (!Number.isSafeInteger(messageId) || messageId < 1 ||
        !Number.isSafeInteger(index) || index < 0) {
      res.status(400).json({ error: "Invalid support image request." });
      return;
    }

    const [message] = await db.select().from(supportMessagesTable)
      .where(eq(supportMessagesTable.id, messageId)).limit(1);
    const objectPath = message?.imagePaths?.[index];
    if (!message || !objectPath || !objectPath.startsWith("/objects/uploads/support/") ||
        objectPath.includes("..")) {
      res.status(404).json({ error: "Support image not found." });
      return;
    }

    const [thread] = await db.select({
      userId: supportThreadsTable.userId,
    }).from(supportThreadsTable)
      .where(eq(supportThreadsTable.id, message.threadId))
      .limit(1);
    if (!thread || (!req.isAdmin && thread.userId !== req.userId) ||
        !isSafeSupportPath(objectPath, thread.userId)) {
      res.status(404).json({ error: "Support image not found." });
      return;
    }

    const blob = await get(objectPath.slice("/objects/".length), { access: "private", useCache: false });
    if (!blob || blob.statusCode !== 200 || !blob.stream ||
        !SUPPORT_IMAGE_TYPES.has(blob.blob.contentType ?? "")) {
      res.status(404).json({ error: "Support image not found." });
      return;
    }
    res.setHeader("Content-Type", blob.blob.contentType!);
    if (blob.blob.size !== null) res.setHeader("Content-Length", String(blob.blob.size));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");
    Readable.fromWeb(blob.stream).on("error", (err) => res.destroy(err)).pipe(res);
  } catch (err) {
    req.log.error({ err }, "Could not stream private support image");
    if (!res.headersSent) res.status(500).json({ error: "Could not load support image." });
    else res.destroy(err as Error);
  }
});

router.get("/admin/support/threads", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const parsed = AdminListSupportThreadsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const statusCondition = parsed.data.status === "all"
    ? undefined
    : parsed.data.status === "active"
      ? inArray(supportThreadsTable.status, ["open", "replied"])
      : eq(supportThreadsTable.status, parsed.data.status);
  const searchTerm = parsed.data.search?.trim();
  const escapedSearch = searchTerm?.replace(/[\\%_]/g, "\\$&");
  const searchCondition = escapedSearch
    ? or(
        ilike(usersTable.name, `%${escapedSearch}%`),
        ilike(usersTable.email, `%${escapedSearch}%`),
        ilike(usersTable.uid, `%${escapedSearch}%`),
      )
    : undefined;
  const conditions = statusCondition && searchCondition
    ? and(statusCondition, searchCondition)
    : statusCondition ?? searchCondition;
  const rows = await db
    .select({
      thread: supportThreadsTable,
      workerId: usersTable.id,
      workerUid: usersTable.uid,
      workerName: usersTable.name,
      workerEmail: usersTable.email,
    })
    .from(supportThreadsTable)
    .innerJoin(usersTable, eq(supportThreadsTable.userId, usersTable.id))
    .where(conditions)
    .orderBy(
      desc(supportThreadsTable.updatedAt),
    )
    .limit(200);

  const threadIds = rows.map(({ thread }) => thread.id);
  const messages = threadIds.length
    ? await db
        .select()
        .from(supportMessagesTable)
        .where(inArray(supportMessagesTable.threadId, threadIds))
        .orderBy(desc(supportMessagesTable.createdAt), desc(supportMessagesTable.id))
    : [];
  const latestByThread = new Map<number, string>();
  for (const message of messages) {
    if (!latestByThread.has(message.threadId)) {
      latestByThread.set(message.threadId, message.body || ((message.imagePaths ?? []).length ? "📷 Image attachment" : ""));
    }
  }

  res.json(AdminListSupportThreadsResponse.parse(rows.map(({ thread, workerId, workerUid, workerName, workerEmail }) => ({
    id: thread.id,
    workerId,
    workerUid,
    workerName,
    workerEmail,
    status: thread.status,
    latestMessage: latestByThread.get(thread.id) ?? "",
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
  }))));
});

router.get("/admin/support/threads/:id", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const params = AdminGetSupportThreadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const response = await getAdminThread(params.data.id);
  if (!response) {
    res.status(404).json({ error: "Support thread not found." });
    return;
  }
  res.json(response);
});

router.post("/admin/support/threads/:id/resolve", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const params = AdminResolveSupportThreadParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [thread] = await db
    .update(supportThreadsTable)
    .set({ status: "resolved", updatedAt: new Date() })
    .where(eq(supportThreadsTable.id, params.data.id))
    .returning({ id: supportThreadsTable.id });

  if (!thread) {
    res.status(404).json({ error: "Support thread not found." });
    return;
  }

  const response = await getAdminThread(thread.id);
  if (!response) {
    res.status(404).json({ error: "Support thread not found." });
    return;
  }
  res.json(response);
});

router.post("/admin/support/threads/:id/messages", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const params = AdminCreateSupportMessageParams.safeParse(req.params);
  const parsed = AdminCreateSupportMessageBody.safeParse(req.body);
  const body = parsed.success ? parsed.data.body.trim() : "";
  if (!params.success || !parsed.success || !body) {
    res.status(400).json({
      error: !params.success
        ? params.error.message
        : parsed.success
          ? "Message cannot be empty."
          : parsed.error.message,
    });
    return;
  }

  const [thread] = await db
    .select({ id: supportThreadsTable.id })
    .from(supportThreadsTable)
    .where(eq(supportThreadsTable.id, params.data.id))
    .limit(1);
  if (!thread) {
    res.status(404).json({ error: "Support thread not found." });
    return;
  }

  await insertMessage(thread.id, "admin", req.userId!, body, "replied");
  const response = await getAdminThread(thread.id);
  if (!response) {
    res.status(404).json({ error: "Support thread not found." });
    return;
  }
  res.status(201).json(response);
});

export default router;

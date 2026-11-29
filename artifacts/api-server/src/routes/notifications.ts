import { Router } from "express";
import { db, notificationReadsTable, notificationsTable } from "@workspace/db";
import { and, desc, eq, or } from "drizzle-orm";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

router.get("/notifications", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const notifs = await db.select({
      notification: notificationsTable,
      readReceiptId: notificationReadsTable.notificationId,
    }).from(notificationsTable)
      .leftJoin(
        notificationReadsTable,
        and(
          eq(notificationReadsTable.userId, req.userId!),
          eq(notificationReadsTable.notificationId, notificationsTable.id),
        ),
      )
      .where(or(eq(notificationsTable.userId, req.userId!), eq(notificationsTable.isGlobal, true)))
      .orderBy(desc(notificationsTable.createdAt))
      .limit(50);

    res.json(notifs.map(({ notification, readReceiptId }) => ({
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: notification.isRead || (readReceiptId !== null && readReceiptId !== undefined),
      createdAt: notification.createdAt.toISOString(),
    })));
  } catch (err) {
    req.log.error({ err }, "Could not load notifications");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/notifications/:id/read", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const rawId = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"];
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(400).json({ error: "Invalid notification." });
      return;
    }

    const notification = await db.transaction(async (tx) => {
      const [found] = await tx.select().from(notificationsTable)
        .where(and(
          eq(notificationsTable.id, id),
          or(
            eq(notificationsTable.userId, req.userId!),
            eq(notificationsTable.isGlobal, true),
          ),
        ))
        .limit(1);

      if (!found || (!found.isGlobal && found.userId !== req.userId)) return null;

      if (found.isGlobal) {
        await tx.insert(notificationReadsTable)
          .values({ userId: req.userId!, notificationId: found.id })
          .onConflictDoNothing();
      } else {
        await tx.update(notificationsTable)
          .set({ isRead: true })
          .where(and(
            eq(notificationsTable.id, found.id),
            eq(notificationsTable.userId, req.userId!),
          ));
      }

      return found;
    });

    if (!notification) {
      res.status(404).json({ error: "Notification not found." });
      return;
    }

    res.json({
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      isRead: true,
      createdAt: notification.createdAt.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "Could not mark notification as read");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/notifications/read-all", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    await db.transaction(async (tx) => {
      await tx.update(notificationsTable).set({ isRead: true })
        .where(and(
          eq(notificationsTable.userId, req.userId!),
          eq(notificationsTable.isGlobal, false),
        ));

      const globalNotifications = await tx.select({ id: notificationsTable.id })
        .from(notificationsTable)
        .where(eq(notificationsTable.isGlobal, true));

      if (globalNotifications.length > 0) {
        await tx.insert(notificationReadsTable)
          .values(globalNotifications.map(({ id }) => ({
            userId: req.userId!,
            notificationId: id,
          })))
          .onConflictDoNothing();
      }
    });
    res.json({ message: "All notifications marked as read" });
  } catch (err) {
    req.log.error({ err }, "Could not mark notifications as read");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;

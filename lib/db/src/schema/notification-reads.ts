import { createInsertSchema } from "drizzle-zod";
import { integer, pgTable, primaryKey, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { notificationsTable } from "./notifications";
import { usersTable } from "./users";

export const notificationReadsTable = pgTable(
  "notification_reads",
  {
    userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    notificationId: integer("notification_id").notNull().references(() => notificationsTable.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ name: "notification_reads_pk", columns: [table.userId, table.notificationId] })],
);

export const insertNotificationReadSchema = createInsertSchema(notificationReadsTable).omit({ readAt: true });
export type InsertNotificationRead = z.infer<typeof insertNotificationReadSchema>;
export type NotificationRead = typeof notificationReadsTable.$inferSelect;

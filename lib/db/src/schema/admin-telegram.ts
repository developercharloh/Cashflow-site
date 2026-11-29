import { createInsertSchema } from "drizzle-zod";
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { z } from "zod/v4";

export const adminTelegramSettingsTable = pgTable("admin_telegram_settings", {
  id: integer("id").primaryKey().default(1),
  encryptedBotToken: text("encrypted_bot_token").notNull(),
  botUsername: text("bot_username").notNull(),
  chatId: text("chat_id"),
  pendingStartHash: text("pending_start_hash"),
  pendingStartExpiresAt: timestamp("pending_start_expires_at", { withTimezone: true }),
  lastSuccessfulDeliveryAt: timestamp("last_successful_delivery_at", { withTimezone: true }),
  lastFailedDeliveryAt: timestamp("last_failed_delivery_at", { withTimezone: true }),
  lastFailureReason: text("last_failure_reason"),
  updatedByAdminId: integer("updated_by_admin_id").references(() => usersTable.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertAdminTelegramSettingsSchema = createInsertSchema(adminTelegramSettingsTable).omit({
  updatedAt: true,
});
export type InsertAdminTelegramSettings = z.infer<typeof insertAdminTelegramSettingsSchema>;
export type AdminTelegramSettings = typeof adminTelegramSettingsTable.$inferSelect;

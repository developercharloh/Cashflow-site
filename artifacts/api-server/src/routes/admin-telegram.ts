import { Router } from "express";
import { randomBytes } from "node:crypto";
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { db, adminTelegramSettingsTable } from "@workspace/db";
import {
  AdminConfigureTelegramBody,
  AdminConnectTelegramPrivateChatResponse,
  AdminConfigureTelegramResponse,
  AdminCreateTelegramPrivateLinkResponse,
  AdminDisconnectTelegramResponse,
  AdminGetTelegramStatusResponse,
  AdminTestTelegramResponse,
  type AdminTelegramStatus,
} from "@workspace/api-zod";
import { requireAdmin, type AuthRequest } from "../middlewares/requireAuth";
import {
  callTelegramApi,
  decryptTelegramBotToken,
  encryptTelegramBotToken,
  hashTelegramStartCode,
  matchesTelegramStartCode,
  recordAdminTelegramDelivery,
  sendAdminTelegramText,
} from "../lib/admin-telegram";

const router = Router();
const SETTINGS_ID = 1;
const PRIVATE_LINK_LIFETIME_MS = 10 * 60 * 1000;

type TelegramUserUpdate = {
  update_id: number;
  message?: {
    text?: string;
    chat?: { id?: number | string; type?: string };
  };
};

function toStatus(
  settings: typeof adminTelegramSettingsTable.$inferSelect | undefined,
): AdminTelegramStatus {
  return {
    configured: !!settings,
    botName: settings?.botUsername ?? null,
    chatConnected: !!settings?.chatId,
    serverTokenAvailable: !!process.env.TELEGRAM_BOT_TOKEN?.trim(),
    lastSuccessfulDeliveryAt: settings?.lastSuccessfulDeliveryAt ?? null,
    lastFailedDeliveryAt: settings?.lastFailedDeliveryAt ?? null,
    lastFailureReason: settings?.lastFailureReason === "temporarily_unavailable" ||
      settings?.lastFailureReason === "delivery_rejected"
      ? settings.lastFailureReason
      : null,
  };
}

async function getSettings() {
  const [settings] = await db.select().from(adminTelegramSettingsTable)
    .where(eq(adminTelegramSettingsTable.id, SETTINGS_ID));
  return settings;
}

router.get("/admin/telegram", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  try {
    res.json(AdminGetTelegramStatusResponse.parse(toStatus(await getSettings())));
  } catch (error) {
    req.log.error({ error }, "Could not load Telegram settings");
    res.status(500).json({ error: "Could not load Telegram settings." });
  }
});

router.post("/admin/telegram/configure", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  const input = AdminConfigureTelegramBody.safeParse(req.body ?? {});
  if (!input.success) {
    res.status(400).json({ error: "Enter a valid Telegram bot token." });
    return;
  }

  const token = input.data.botToken?.trim() || process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || token.length > 256) {
    res.status(400).json({ error: "Enter a bot token or add one to server secrets first." });
    return;
  }

  try {
    const botResponse = await callTelegramApi(token, "getMe");
    if (!botResponse.ok) {
      req.log.warn({ status: botResponse.status, errorCode: botResponse.errorCode }, "Telegram rejected a bot connection");
      res.status(400).json({ error: "Telegram could not verify this bot token." });
      return;
    }

    const bot = botResponse.result as { username?: unknown } | undefined;
    const username = typeof bot?.username === "string" ? bot.username.trim() : "";
    if (!username) {
      res.status(400).json({ error: "Telegram did not return a bot username." });
      return;
    }

    const encryptedBotToken = encryptTelegramBotToken(token);
    await db.insert(adminTelegramSettingsTable).values({
      id: SETTINGS_ID,
      encryptedBotToken,
      botUsername: username,
      chatId: null,
      pendingStartHash: null,
      pendingStartExpiresAt: null,
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
      updatedByAdminId: req.userId!,
    }).onConflictDoUpdate({
      target: adminTelegramSettingsTable.id,
      set: {
        encryptedBotToken,
        botUsername: username,
        chatId: null,
        pendingStartHash: null,
        pendingStartExpiresAt: null,
        lastSuccessfulDeliveryAt: null,
        lastFailedDeliveryAt: null,
        lastFailureReason: null,
        updatedByAdminId: req.userId!,
        updatedAt: new Date(),
      },
    });

    res.json(AdminConfigureTelegramResponse.parse(toStatus(await getSettings())));
  } catch (error) {
    req.log.error({ error }, "Could not configure Telegram bot");
    res.status(500).json({ error: "Could not save Telegram settings securely." });
  }
});

router.post("/admin/telegram/private-link", requireAdmin, async (_req: AuthRequest, res): Promise<void> => {
  try {
    const settings = await getSettings();
    if (!settings) {
      res.status(404).json({ error: "Configure a Telegram bot first." });
      return;
    }

    const challenge = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + PRIVATE_LINK_LIFETIME_MS);
    await db.update(adminTelegramSettingsTable).set({
      pendingStartHash: hashTelegramStartCode(challenge),
      pendingStartExpiresAt: expiresAt,
      updatedAt: new Date(),
    }).where(eq(adminTelegramSettingsTable.id, SETTINGS_ID));

    res.json(AdminCreateTelegramPrivateLinkResponse.parse({
      botName: settings.botUsername,
      deepLink: `https://t.me/${encodeURIComponent(settings.botUsername)}?start=${challenge}`,
    }));
  } catch (error) {
    _req.log.error({ error }, "Could not create a Telegram private link");
    res.status(500).json({ error: "Could not create the private Telegram link." });
  }
});

router.post("/admin/telegram/connect-private-chat", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  try {
    const settings = await getSettings();
    if (!settings?.pendingStartHash || !settings.pendingStartExpiresAt) {
      res.status(409).json({ error: "This private connection link is no longer active. Create a new link and try again." });
      return;
    }
    if (settings.pendingStartExpiresAt.getTime() <= Date.now()) {
      res.status(409).json({ error: "The private connection link expired. Create a new link and try again." });
      return;
    }

    const token = decryptTelegramBotToken(settings.encryptedBotToken);
    const updatesResponse = await callTelegramApi(token, "getUpdates", {
      allowed_updates: ["message"],
      limit: 100,
    });
    if (!updatesResponse.ok) {
      req.log.warn({ status: updatesResponse.status, errorCode: updatesResponse.errorCode }, "Could not read Telegram bot updates");
      res.status(502).json({ error: "Could not check the private Telegram chat. Try again." });
      return;
    }

    const updates = Array.isArray(updatesResponse.result)
      ? updatesResponse.result as TelegramUserUpdate[]
      : [];
    const matchingUpdate = updates.find((update) => {
      const message = update.message;
      const chat = message?.chat;
      const text = typeof message?.text === "string" ? message.text.trim() : "";
      const [command, challenge] = text.split(/\s+/, 2);
      return chat?.type === "private" &&
        !!chat.id &&
        command?.split("@")[0] === "/start" &&
        !!challenge &&
        matchesTelegramStartCode(challenge, settings.pendingStartHash!);
    });

    if (!matchingUpdate?.message?.chat?.id) {
      res.status(409).json({ error: "Private start message not found yet. Open the link and press Start, then check again." });
      return;
    }

    const linked = await db.update(adminTelegramSettingsTable).set({
      chatId: String(matchingUpdate.message.chat.id),
      pendingStartHash: null,
      pendingStartExpiresAt: null,
      updatedByAdminId: req.userId!,
      updatedAt: new Date(),
    }).where(and(
      eq(adminTelegramSettingsTable.id, SETTINGS_ID),
      isNotNull(adminTelegramSettingsTable.pendingStartHash),
      gt(adminTelegramSettingsTable.pendingStartExpiresAt, new Date()),
    )).returning({ id: adminTelegramSettingsTable.id });
    if (linked.length === 0) {
      res.status(409).json({ error: "The private connection link expired. Create a new link and try again." });
      return;
    }

    res.json(AdminConnectTelegramPrivateChatResponse.parse(toStatus(await getSettings())));
  } catch (error) {
    req.log.error({ error }, "Could not connect the private Telegram chat");
    res.status(500).json({ error: "Could not connect the private Telegram chat." });
  }
});

router.post("/admin/telegram/test", requireAdmin, async (req: AuthRequest, res): Promise<void> => {
  try {
    const settings = await getSettings();
    if (!settings?.chatId) {
      res.status(409).json({ error: "Connect your private Telegram chat first." });
      return;
    }

    const token = decryptTelegramBotToken(settings.encryptedBotToken);
    const delivery = await sendAdminTelegramText(
      token,
      settings.chatId,
      "Lipwa Tasks Telegram alerts are connected. This is a private test message.",
    );
    await recordAdminTelegramDelivery(delivery);
    const currentStatus = toStatus(await getSettings());
    res.json(AdminTestTelegramResponse.parse({
      sent: delivery.sent,
      lastSuccessfulDeliveryAt: currentStatus.lastSuccessfulDeliveryAt,
      lastFailedDeliveryAt: currentStatus.lastFailedDeliveryAt,
      lastFailureReason: currentStatus.lastFailureReason,
    }));
  } catch (error) {
    req.log.error({ error }, "Could not send a Telegram test message");
    res.status(500).json({ error: "Could not send the test message." });
  }
});

router.delete("/admin/telegram", requireAdmin, async (_req: AuthRequest, res): Promise<void> => {
  try {
    await db.delete(adminTelegramSettingsTable)
      .where(eq(adminTelegramSettingsTable.id, SETTINGS_ID));
    res.json(AdminDisconnectTelegramResponse.parse({ message: "Telegram alerts disconnected." }));
  } catch {
    res.status(500).json({ error: "Could not disconnect Telegram alerts." });
  }
});

export default router;

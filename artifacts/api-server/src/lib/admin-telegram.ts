import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

type AdminTelegramEvent =
  | { type: "signup"; userId: number }
  | { type: "topup"; userId: number; amount: number; method: string }
  | { type: "withdrawal"; userId: number; amount: number; method: string };

function safeText(value: unknown, maxLength = 120): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function formatEvent(event: AdminTelegramEvent, name: string): string {
  const lines = [
    event.type === "signup"
      ? "New user signup"
      : event.type === "topup"
        ? "Wallet top-up confirmed"
        : "Withdrawal requested",
    `Name: ${name || "Unknown user"}`,
    `User ID: ${event.userId}`,
  ];

  if (event.type !== "signup") {
    lines.push(`Amount: $${event.amount.toFixed(2)}`);
    lines.push(`Method: ${safeText(event.method, 60) || "Not specified"}`);
  }

  return lines.join("\n");
}

async function sendMessage(token: string, chatId: string, text: string): Promise<void> {
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(5_000),
      });
      lastStatus = response.status;

      if (response.ok) {
        const result = await response.json() as { ok?: boolean };
        if (result.ok) return;
      } else if (response.status < 500 && response.status !== 429) {
        break;
      }
    } catch {
      // A notification failure must not undo a completed account or wallet action.
    }

    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
  }

  logger.warn({ status: lastStatus }, "Could not deliver an admin Telegram notification");
}

export async function notifyAdminTelegram(event: AdminTelegramEvent): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return;

  let name = "Unknown user";
  try {
    const [user] = await db.select({ name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.id, event.userId));
    name = safeText(user?.name) || name;
  } catch (error) {
    logger.warn({ error, event: event.type }, "Could not prepare an admin Telegram notification");
  }

  await sendMessage(token, chatId, formatEvent(event, name));
}

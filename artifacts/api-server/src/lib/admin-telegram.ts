import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { db, adminTelegramSettingsTable, usersTable } from "@workspace/db";
import { count, eq } from "drizzle-orm";
import { logger } from "./logger";

type AdminTelegramEvent =
  | { type: "signup"; userId: number }
  | { type: "kyc_request"; userId: number }
  | { type: "topup"; userId: number; amount: number; method: string }
  | { type: "withdrawal"; userId: number; amount: number; method: string }
  | { type: "support_message"; userId: number; body: string; hasImage: boolean };

const ADMIN_SUPPORT_INBOX_URL = "https://taskearn-admin.vercel.app/admin/support";
const SENSITIVE_SUPPORT_LINE =
  /\b(password|passcode|pin|otp|one[- ]time code|verification code|login code|secret|token|credential|api key|access key|private key|payout|withdrawal|bank|account number|account details|paybill|till number|m-?pesa|mobile money|beneficiary|routing number|swift|iban)\b/i;

type TelegramApiResponse =
  | { ok: true; result: unknown }
  | { ok: false; status: number; errorCode?: number };

export type TelegramDeliveryFailureReason = "temporarily_unavailable" | "delivery_rejected";
export type TelegramDeliveryResult =
  | { sent: true; failureReason: null }
  | { sent: false; failureReason: TelegramDeliveryFailureReason };

function safeText(value: unknown, maxLength = 120): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function safeSupportPreview(body: string, hasImage: boolean): string {
  const lines = body
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, " ")
    .split(/\r?\n/)
    .filter((line) => !SENSITIVE_SUPPORT_LINE.test(line))
    .map((line) => line
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email removed]")
      .replace(/https?:\/\/\S+/gi, "[link removed]")
      .replace(/(?<!\w)\+?\d[\d\s().-]{5,}\d(?!\w)/g, "[number removed]"))
    .join(" ");
  const preview = safeText(lines, 180);
  if (preview) return preview;
  return hasImage ? "Image attachment (not included)" : "No safe text preview available";
}

function formatEvent(
  event: AdminTelegramEvent,
  name: string,
  uid: string,
  totalUsers?: number,
): string {
  const title = {
    signup: "👤 New user signup",
    kyc_request: "🪪 New KYC request",
    topup: "✅ Wallet top-up confirmed",
    withdrawal: "💸 Withdrawal requested",
    support_message: "💬 New support message",
  }[event.type];
  const lines = [
    title,
    `Name: ${name || "Unknown user"}`,
    `User ID: ${uid}`,
  ];

  if (event.type === "signup") {
    if (typeof totalUsers !== "number") {
      throw new Error("A numeric user total is required for signup notifications.");
    }
    lines.push(`Total users: ${totalUsers}`);
  } else if (event.type === "kyc_request") {
    lines.push("Status: Pending review");
  } else if (event.type === "topup" || event.type === "withdrawal") {
    lines.push(`Amount: $${event.amount.toFixed(2)}`);
    lines.push(`Method: ${safeText(event.method, 60) || "Not specified"}`);
  } else if (event.type === "support_message") {
    lines.push(`Message preview: ${safeSupportPreview(event.body, event.hasImage)}`);
    lines.push(`Open support inbox: ${ADMIN_SUPPORT_INBOX_URL}`);
  }

  return lines.join("\n");
}

function deriveEncryptionKey(): Buffer {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error("SESSION_SECRET is unavailable.");
  return Buffer.from(hkdfSync(
    "sha256",
    sessionSecret,
    "lipwa-admin-telegram",
    "bot-token-encryption-v1",
    32,
  ));
}

export function encryptTelegramBotToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptTelegramBotToken(value: string): string {
  const [ivValue, tagValue, encryptedValue, ...extra] = value.split(".");
  if (!ivValue || !tagValue || !encryptedValue || extra.length > 0) {
    throw new Error("Stored Telegram token is invalid.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveEncryptionKey(),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function hashTelegramStartCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function matchesTelegramStartCode(code: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashTelegramStartCode(code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function callTelegramApi(
  token: string,
  method: string,
  payload: Record<string, unknown> = {},
): Promise<TelegramApiResponse> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    });
    let body: { ok?: boolean; result?: unknown; error_code?: number };
    try {
      body = await response.json() as typeof body;
    } catch {
      return { ok: false, status: response.status };
    }
    if (!response.ok || body.ok !== true) {
      return {
        ok: false,
        status: response.status,
        ...(typeof body.error_code === "number" ? { errorCode: body.error_code } : {}),
      };
    }
    return { ok: true, result: body.result };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function sendAdminTelegramText(token: string, chatId: string, text: string): Promise<TelegramDeliveryResult> {
  let lastStatus = 0;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await callTelegramApi(token, "sendMessage", { chat_id: chatId, text });
    if (response.ok) return { sent: true, failureReason: null };
    lastStatus = response.status;
    if (response.status > 0 && response.status < 500 && response.status !== 429) break;
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
  }

  logger.warn({ status: lastStatus }, "Could not deliver an admin Telegram notification");
  return {
    sent: false,
    failureReason: lastStatus === 0 || lastStatus === 429 || lastStatus >= 500
      ? "temporarily_unavailable"
      : "delivery_rejected",
  };
}

export async function recordAdminTelegramDelivery(result: TelegramDeliveryResult): Promise<void> {
  const deliveredAt = new Date();
  const deliveryState = result.sent
    ? { lastSuccessfulDeliveryAt: deliveredAt }
    : {
        lastFailedDeliveryAt: deliveredAt,
        lastFailureReason: result.failureReason,
      };
  try {
    await db.update(adminTelegramSettingsTable)
      .set(deliveryState)
      .where(eq(adminTelegramSettingsTable.id, 1));
  } catch {
    logger.warn("Could not record admin Telegram delivery health");
  }
}

export async function notifyAdminTelegram(event: AdminTelegramEvent): Promise<void> {
  try {
    const [settings] = await db.select().from(adminTelegramSettingsTable)
      .where(eq(adminTelegramSettingsTable.id, 1));
    if (!settings?.chatId) return;

    const token = decryptTelegramBotToken(settings.encryptedBotToken);
    let name = "Unknown user";
    let uid = "Unavailable";
    let totalUsers: number | undefined;
    try {
      const [user] = await db.select({ name: usersTable.name, uid: usersTable.uid })
        .from(usersTable)
        .where(eq(usersTable.id, event.userId));
      name = safeText(user?.name) || name;
      const publicUid = safeText(user?.uid, 10);
      if (/^[A-Z0-9]{10}$/.test(publicUid)) uid = publicUid;
    } catch {
      // Do not expose the internal numeric database ID if user details cannot load.
    }

    if (event.type === "signup") {
      const [userCount] = await db.select({ totalUsers: count() }).from(usersTable);
      if (!Number.isSafeInteger(userCount?.totalUsers) || userCount.totalUsers < 0) {
        throw new Error("Could not determine the total user count for Telegram signup notification.");
      }
      totalUsers = userCount.totalUsers;
    }

    const result = await sendAdminTelegramText(token, settings.chatId, formatEvent(event, name, uid, totalUsers));
    await recordAdminTelegramDelivery(result);
  } catch (error) {
    logger.warn({ error, event: event.type }, "Could not prepare an admin Telegram notification");
  }
}

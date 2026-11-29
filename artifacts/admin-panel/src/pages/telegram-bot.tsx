import { useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Unplug,
  XCircle,
} from "lucide-react";
import { del, get, post } from "../api";
import type {
  AdminTelegramPrivateLink,
  AdminTelegramStatus,
  AdminTelegramTestResponse,
} from "@workspace/api-client-react";

type BusyAction = "load" | "configure" | "link" | "connect" | "test" | "disconnect" | null;

function readableError(error: unknown): string {
  if (!(error instanceof Error)) return "Please try again.";
  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === "string") return parsed.error;
  } catch {
    // Use the plain error message below.
  }
  return error.message || "Please try again.";
}

const EMPTY_STATUS: AdminTelegramStatus = {
  configured: false,
  botName: null,
  chatConnected: false,
  serverTokenAvailable: false,
  lastSuccessfulDeliveryAt: null,
  lastFailedDeliveryAt: null,
  lastFailureReason: null,
};

function formatDeliveryTime(value: string | Date | null | undefined): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function deliveryDateTime(value: string | Date | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function failureDescription(reason: AdminTelegramStatus["lastFailureReason"]): string {
  if (reason === "delivery_rejected") {
    return "Telegram rejected the alert. Check that the bot token and private chat are still valid.";
  }
  if (reason === "temporarily_unavailable") {
    return "Telegram was temporarily unavailable. Check again after the service recovers.";
  }
  return "Telegram could not deliver an alert.";
}

export default function AdminTelegramBotPage() {
  const [status, setStatus] = useState<AdminTelegramStatus | null>(null);
  const [token, setToken] = useState("");
  const [privateLink, setPrivateLink] = useState<AdminTelegramPrivateLink | null>(null);
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [busy, setBusy] = useState<BusyAction>("load");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    get<AdminTelegramStatus>("/admin/telegram")
      .then((nextStatus) => {
        if (active) setStatus(nextStatus);
      })
      .catch((loadError: unknown) => {
        if (active) setError(readableError(loadError));
      })
      .finally(() => {
        if (active) setBusy(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const createPrivateLink = async () => {
    setBusy("link");
    setError("");
    setNotice("");
    try {
      const link = await post<AdminTelegramPrivateLink>("/admin/telegram/private-link", {});
      setPrivateLink(link);
      setNotice("Private connection link created. It expires in 10 minutes.");
    } catch (linkError) {
      setError(readableError(linkError));
    } finally {
      setBusy(null);
    }
  };

  const configureBot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy("configure");
    setError("");
    setNotice("");
    try {
      const nextStatus = await post<AdminTelegramStatus>(
        "/admin/telegram/configure",
        token.trim() ? { botToken: token.trim() } : {},
      );
      setStatus(nextStatus);
      setToken("");
      setShowTokenForm(false);
      const link = await post<AdminTelegramPrivateLink>("/admin/telegram/private-link", {});
      setPrivateLink(link);
      setNotice("Bot verified and saved securely. Open the private link to connect your chat.");
    } catch (configureError) {
      setError(readableError(configureError));
    } finally {
      setBusy(null);
    }
  };

  const connectPrivateChat = async () => {
    setBusy("connect");
    setError("");
    setNotice("");
    try {
      const nextStatus = await post<AdminTelegramStatus>("/admin/telegram/connect-private-chat", {});
      setStatus(nextStatus);
      setPrivateLink(null);
      setNotice("Your private chat is connected. No group was linked.");
    } catch (connectError) {
      setError(readableError(connectError));
    } finally {
      setBusy(null);
    }
  };

  const sendTestMessage = async () => {
    setBusy("test");
    setError("");
    setNotice("");
    try {
      const result = await post<AdminTelegramTestResponse>("/admin/telegram/test", {});
      setStatus((current) => current ? {
        ...current,
        lastSuccessfulDeliveryAt: result.lastSuccessfulDeliveryAt,
        lastFailedDeliveryAt: result.lastFailedDeliveryAt,
        lastFailureReason: result.lastFailureReason,
      } : current);
      if (result.sent) {
        setNotice("Test message sent to your private Telegram chat.");
      } else {
        setError("Telegram could not deliver the test message.");
      }
    } catch (testError) {
      setError(readableError(testError));
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    if (!window.confirm("Disconnect Telegram alerts? New signup and wallet alerts will stop.")) return;
    setBusy("disconnect");
    setError("");
    setNotice("");
    try {
      await del("/admin/telegram");
      setStatus(EMPTY_STATUS);
      setPrivateLink(null);
      setToken("");
      setShowTokenForm(false);
      setNotice("Telegram alerts disconnected.");
    } catch (disconnectError) {
      setError(readableError(disconnectError));
    } finally {
      setBusy(null);
    }
  };

  const isBusy = busy !== null;

  return (
    <div className="mx-auto max-w-4xl space-y-6" data-testid="admin-telegram-page">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Admin settings</p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Support Bot</h1>
        <p className="max-w-2xl text-sm leading-6 text-slate-600">
          Connect a private Telegram chat for alerts when users sign up, complete a top-up, or request a withdrawal.
        </p>
      </header>

      {error && (
        <div role="alert" data-testid="telegram-error" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" data-testid="telegram-notice" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {busy === "load" && !status ? (
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600" role="status">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading bot settings…
        </div>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="telegram-connection-title">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="telegram-connection-title" className="text-lg font-semibold text-slate-900">Telegram connection</h2>
                  <p className="mt-1 text-sm text-slate-600">The bot sends alerts only to your linked private chat.</p>
                </div>
              </div>
              <span
                data-testid="telegram-connection-status"
                className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-xs font-semibold ${
                  status?.chatConnected
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${status?.chatConnected ? "bg-emerald-600" : "bg-amber-500"}`} />
                {status?.chatConnected ? "Connected" : status?.configured ? "Private chat not linked" : "Not configured"}
              </span>
            </div>

            {status?.chatConnected && !showTokenForm ? (
              <div className="mt-6 space-y-5">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4">
                  <p className="text-sm font-semibold text-emerald-950">Private chat linked</p>
                  <p className="mt-1 text-sm leading-6 text-emerald-900">
                    @{status.botName} is connected. Alerts go directly to your private conversation; groups and channels are ignored.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    data-testid="button-telegram-test"
                    onClick={() => void sendTestMessage()}
                    disabled={isBusy}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy === "test" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send test message
                  </button>
                  <button
                    type="button"
                    data-testid="button-telegram-replace"
                    onClick={() => {
                      setShowTokenForm(true);
                      setPrivateLink(null);
                      setNotice("Replace the bot token, then connect the new private chat.");
                    }}
                    disabled={isBusy}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    Replace bot
                  </button>
                  <button
                    type="button"
                    data-testid="button-telegram-disconnect"
                    onClick={() => void disconnect()}
                    disabled={isBusy}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                  >
                    {busy === "disconnect" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Unplug className="h-4 w-4" />}
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <LockKeyhole className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                      Token stays private
                    </div>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      The bot token is sent to the protected API and encrypted before storage. It is never sent back to this page.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <MessageCircle className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                      Private chat only
                    </div>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      A one-time link pairs your own direct chat. The connection step rejects groups and channels.
                    </p>
                  </div>
                </div>

                {privateLink ? (
                  <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
                      <div>
                        <h3 className="text-sm font-semibold text-emerald-950">Connect your private chat</h3>
                        <p className="mt-1 text-sm leading-6 text-emerald-900">
                          Open @{privateLink.botName} with this private link and press Start. Then return here and check the connection.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <a
                        href={privateLink.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="link-telegram-private"
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900"
                      >
                        Open private bot <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        data-testid="button-telegram-check-chat"
                        onClick={() => void connectPrivateChat()}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-50 disabled:opacity-60"
                      >
                        {busy === "connect" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        Check private chat
                      </button>
                      <button
                        type="button"
                        data-testid="button-telegram-new-link"
                        onClick={() => void createPrivateLink()}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 underline underline-offset-4 disabled:opacity-60"
                      >
                        {busy === "link" ? (
                          <span className="inline-flex items-center gap-2">
                            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                            Creating link…
                          </span>
                        ) : "Create a new link"}
                      </button>
                      <button
                        type="button"
                        data-testid="button-telegram-change-token"
                        onClick={() => {
                          setShowTokenForm(true);
                          setPrivateLink(null);
                          setToken("");
                        }}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 underline underline-offset-4 disabled:opacity-60"
                      >
                        Change bot token
                      </button>
                    </div>
                    {(notice || error) && (
                      <p
                        role={error ? "alert" : "status"}
                        data-testid="telegram-link-feedback"
                        className={`text-sm leading-6 ${error ? "text-red-800" : "text-emerald-900"}`}
                      >
                        {error || notice}
                      </p>
                    )}
                  </div>
                ) : status?.configured && !showTokenForm ? (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm font-semibold text-slate-900">Bot verified: @{status.botName}</p>
                    <p className="text-sm leading-6 text-slate-600">Create a private link, open it in Telegram, and press Start to pair your chat.</p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        data-testid="button-telegram-create-link"
                        onClick={() => void createPrivateLink()}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-60"
                      >
                        {busy === "link" ? (
                          <>
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                            Creating link…
                          </>
                        ) : (
                          <>
                            <MessageCircle className="h-4 w-4" />
                            Create private connection link
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        data-testid="button-telegram-change-token"
                        onClick={() => setShowTokenForm(true)}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 underline underline-offset-4 disabled:opacity-60"
                      >
                        Change bot token
                      </button>
                      <button
                        type="button"
                        data-testid="button-telegram-disconnect"
                        onClick={() => void disconnect()}
                        disabled={isBusy}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                      >
                        {busy === "disconnect" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Unplug className="h-4 w-4" />}
                        Disconnect
                      </button>
                    </div>
                    {(notice || error) && (
                      <p
                        role={error ? "alert" : "status"}
                        data-testid="telegram-link-feedback"
                        className={`text-sm leading-6 ${error ? "text-red-800" : "text-emerald-900"}`}
                      >
                        {error || notice}
                      </p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={(event) => void configureBot(event)} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                    <div>
                      <label htmlFor="telegram-bot-token" className="block text-sm font-semibold text-slate-900">Telegram bot token</label>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        Create a bot in BotFather and paste its token here. It will only be visible while you enter it.
                      </p>
                    </div>
                    <input
                      id="telegram-bot-token"
                      data-testid="input-telegram-token"
                      type="password"
                      autoComplete="new-password"
                      spellCheck={false}
                      minLength={20}
                      maxLength={256}
                      value={token}
                      onChange={(event) => setToken(event.target.value)}
                      placeholder="Paste the token from BotFather"
                      required={!status?.serverTokenAvailable}
                      className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        data-testid="button-telegram-configure"
                        disabled={isBusy || (!token.trim() && !status?.serverTokenAvailable)}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {busy === "configure" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        {status?.serverTokenAvailable && !token.trim() ? "Use saved server token" : "Verify and save bot"}
                      </button>
                      {status?.serverTokenAvailable && (
                        <span data-testid="text-server-token-ready" className="text-xs font-medium text-emerald-800">
                          A token is already stored in server secrets.
                        </span>
                      )}
                      {status?.configured && (
                        <button
                          type="button"
                          data-testid="button-telegram-cancel-replace"
                          onClick={() => {
                            setShowTokenForm(false);
                            setToken("");
                            setError("");
                          }}
                          disabled={isBusy}
                          className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 underline underline-offset-4 disabled:opacity-60"
                        >
                          Keep current bot
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="telegram-delivery-health-title">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-700">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="telegram-delivery-health-title" className="text-lg font-semibold text-slate-900">Alert delivery health</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">Recent delivery results are recorded without storing alert contents.</p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div data-testid="telegram-last-success" className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Last successful delivery
                </p>
                <time className="mt-2 block text-sm text-emerald-900" dateTime={deliveryDateTime(status?.lastSuccessfulDeliveryAt)}>
                  {formatDeliveryTime(status?.lastSuccessfulDeliveryAt)}
                </time>
              </div>
              <div
                data-testid="telegram-last-failure"
                className={`rounded-xl border p-4 ${
                  status?.lastFailedDeliveryAt
                    ? "border-red-200 bg-red-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <p className={`flex items-center gap-2 text-sm font-semibold ${status?.lastFailedDeliveryAt ? "text-red-950" : "text-slate-900"}`}>
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Last failed delivery
                </p>
                {status?.lastFailedDeliveryAt ? (
                  <>
                    <time className="mt-2 block text-sm text-red-900" dateTime={deliveryDateTime(status.lastFailedDeliveryAt)}>
                      {formatDeliveryTime(status.lastFailedDeliveryAt)}
                    </time>
                    <p className="mt-2 text-xs leading-5 text-red-800">
                      {failureDescription(status.lastFailureReason)}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-slate-600">No failed delivery recorded.</p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="telegram-event-title">
            <h2 id="telegram-event-title" className="text-lg font-semibold text-slate-900">Notifications sent</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                {
                  label: "New signups",
                  sample: "👤 New user signup\nName: Example User\nUser ID: 1042",
                },
                {
                  label: "KYC requests",
                  sample: "🪪 New KYC request\nName: Example User\nUser ID: 1042\nStatus: Pending review",
                },
                {
                  label: "Confirmed top-ups",
                  sample: "✅ Wallet top-up confirmed\nName: Example User\nUser ID: 1042\nAmount: $10.00\nMethod: M-Pesa Express",
                },
                {
                  label: "Withdrawal requests",
                  sample: "💸 Withdrawal requested\nName: Example User\nUser ID: 1042\nAmount: $5.00\nMethod: M-Pesa",
                },
              ].map(({ label, sample }) => (
                <li key={label} data-testid={`telegram-event-${label.toLowerCase().replace(/\s+/g, "-")}`} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-900">{label}</p>
                  <pre className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-white/80 p-3 text-xs leading-5 text-slate-700">{sample}</pre>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-500">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Phone numbers, payout account details, passwords, and bot tokens are never included in alerts.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

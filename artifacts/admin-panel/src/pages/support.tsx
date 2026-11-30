import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowLeft, Check, Loader2, MessageCircle, RefreshCw, Search, Send, X } from "lucide-react";
import { get, getBlob, post } from "../api";
import type { AdminSupportThread, AdminSupportThreadDetail, SupportMessage } from "@workspace/api-client-react";
import { SupportMessageImages } from "@/components/support-message-images";

type StatusFilter = "active" | "open" | "replied" | "resolved" | "all";

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "All live" },
  { value: "open", label: "Needs reply" },
  { value: "replied", label: "Waiting on worker" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All conversations" },
];

function readableError(error: unknown) {
  return error instanceof Error ? error.message : "Please try again.";
}

function waitingAge(updatedAt: string) {
  const elapsedMs = Math.max(0, Date.now() - new Date(updatedAt).getTime());
  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  if (elapsedMinutes < 1) return "under 1m";

  const minutes = elapsedMinutes % 60;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 1) return `${minutes}m`;

  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  return `${hours}h ${minutes}m`;
}

const fetchSupportImage = (messageId: number, index: number) =>
  getBlob(`/support/messages/${messageId}/images/${index}`);

function MessageRow({ message, workerName }: { message: SupportMessage; workerName: string }) {
  const fromAdmin = message.authorType === "admin";
  return (
    <div className={`flex ${fromAdmin ? "justify-end" : "justify-start"}`}>
      <article className={`max-w-[88%] rounded-2xl px-4 py-3 ${fromAdmin ? "bg-blue-600 text-white" : "border border-slate-700 bg-slate-800 text-slate-100"}`}>
        <p className="mb-1 text-[11px] font-semibold opacity-70">{fromAdmin ? "You · Support" : workerName}</p>
        {message.body && <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>}
        <SupportMessageImages messageId={message.id} images={message.images} fetchImage={fetchSupportImage} />
        <time className="mt-2 block text-right text-[10px] opacity-60" dateTime={message.createdAt}>
          {new Date(message.createdAt).toLocaleString()}
        </time>
      </article>
    </div>
  );
}

export default function SupportPage() {
  const [status, setStatus] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [threads, setThreads] = useState<AdminSupportThread[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showConversationOnMobile, setShowConversationOnMobile] = useState(false);
  const [detail, setDetail] = useState<AdminSupportThreadDetail | null>(null);
  const [body, setBody] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [listError, setListError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [sendError, setSendError] = useState("");
  const listRequestId = useRef(0);

  const loadThreads = useCallback(async (quiet = false) => {
    const requestId = ++listRequestId.current;
    if (!quiet) setListLoading(true);
    try {
      const query = new URLSearchParams({ status });
      if (appliedSearch) query.set("search", appliedSearch);
      const result = await get<AdminSupportThread[]>(`/admin/support/threads?${query.toString()}`);
      if (requestId !== listRequestId.current) return;
      setThreads(result);
      setListError("");
      setSelectedId((current) =>
        current !== null && result.some((thread) => thread.id === current)
          ? current
          : result[0]?.id ?? null,
      );
    } catch (error) {
      if (requestId === listRequestId.current) setListError(readableError(error));
    } finally {
      if (!quiet && requestId === listRequestId.current) setListLoading(false);
    }
  }, [appliedSearch, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void loadThreads();
    const timer = window.setInterval(() => void loadThreads(true), 20000);
    return () => window.clearInterval(timer);
  }, [loadThreads]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      setDetailError("");
      return;
    }
    setDetail(null);
    setDetailError("");
    let active = true;
    const loadDetail = async (quiet = false) => {
      if (!quiet) setDetailLoading(true);
      try {
        const result = await get<AdminSupportThreadDetail>(`/admin/support/threads/${selectedId}`);
        if (active) {
          setDetail(result);
          setDetailError("");
        }
      } catch (error) {
        if (active) setDetailError(readableError(error));
      } finally {
        if (active && !quiet) setDetailLoading(false);
      }
    };
    void loadDetail();
    const timer = window.setInterval(() => void loadDetail(true), 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedId]);

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = body.trim();
    if (!selectedId || !trimmed || sending) return;
    setSending(true);
    setSendError("");
    try {
      const result = await post<AdminSupportThreadDetail>(`/admin/support/threads/${selectedId}/messages`, { body: trimmed });
      setDetail(result);
      setBody("");
      await loadThreads(true);
    } catch (error) {
      setSendError(readableError(error));
    } finally {
      setSending(false);
    }
  };

  const resolveThread = async () => {
    if (!selectedId || resolving) return;
    setResolving(true);
    setSendError("");
    try {
      const result = await post<AdminSupportThreadDetail>(`/admin/support/threads/${selectedId}/resolve`);
      setDetail(result);
      await loadThreads(true);
    } catch (error) {
      setSendError(readableError(error));
    } finally {
      setResolving(false);
    }
  };

  const statusLabel = (threadStatus?: AdminSupportThread["status"]) =>
    threadStatus === "open" ? "Needs reply" : threadStatus === "resolved" ? "Resolved" : "Waiting on worker";

  const selected = threads.find((thread) => thread.id === selectedId) ?? detail?.thread;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Support inbox</h1>
          <p className="mt-1 text-sm text-slate-400">See every live user conversation, identify the account, then reply in its thread.</p>
        </div>
        <button type="button" onClick={() => void loadThreads()} className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter support threads">
        {FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => {
              setStatus(filter.value);
              setSelectedId(null);
              setShowConversationOnMobile(false);
            }}
            aria-pressed={status === filter.value}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${status === filter.value ? "border-blue-500 bg-blue-600 text-white" : "border-slate-700 bg-slate-800 text-slate-400 hover:text-white"}`}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <div className="relative max-w-xl">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <label htmlFor="support-thread-search" className="sr-only">Search by worker name, email, or UID</label>
        <input
          id="support-thread-search"
          data-testid="input-support-thread-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, email, or UID"
          maxLength={120}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {search && (
          <button
            type="button"
            data-testid="button-clear-support-search"
            onClick={() => setSearch("")}
            aria-label="Clear support search"
            className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid min-h-[560px] overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60 lg:grid-cols-[minmax(260px,340px)_1fr]">
        <aside className={`${showConversationOnMobile ? "hidden lg:block" : ""} border-b border-slate-800 lg:border-b-0 lg:border-r`} aria-label="Support conversations">
          {listLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-blue-400" /></div>
          ) : listError ? (
            <div role="alert" className="p-5 text-center text-sm text-red-300">{listError}</div>
          ) : !threads.length ? (
            <div data-testid="empty-support-search" className="p-6 text-center text-sm text-slate-500">
              {appliedSearch ? `No conversations found for “${appliedSearch}”.` : "No conversations in this view."}
            </div>
          ) : (
            <ul className="max-h-[65dvh] divide-y divide-slate-800 overflow-y-auto lg:max-h-[560px]">
              {threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    data-testid={`button-support-thread-${thread.id}`}
                    onClick={() => {
                      setSelectedId(thread.id);
                      setShowConversationOnMobile(true);
                    }}
                    aria-current={selectedId === thread.id ? "true" : undefined}
                    className={`w-full p-4 text-left transition-colors ${selectedId === thread.id ? "bg-blue-950/60" : "hover:bg-slate-800/70"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-100">{thread.workerName}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${thread.status === "open" ? "bg-amber-900/50 text-amber-300" : thread.status === "resolved" ? "bg-slate-700 text-slate-300" : "bg-emerald-900/50 text-emerald-300"}`}>
                        {statusLabel(thread.status)}
                      </span>
                    </div>
                    <span className="mt-1 block truncate text-xs text-slate-500">{thread.workerEmail}</span>
                    <span className="mt-1 block text-[10px] font-medium text-blue-300">UID: {thread.workerUid}</span>
                    <span className="mt-2 block line-clamp-2 text-xs leading-5 text-slate-400">{thread.latestMessage}</span>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      {thread.status === "open" && (
                        <span
                          className={`text-[10px] font-semibold ${Date.now() - new Date(thread.updatedAt).getTime() >= 86_400_000 ? "text-rose-300" : "text-amber-300"}`}
                          title={`Waiting since ${new Date(thread.updatedAt).toLocaleString()}`}
                        >
                          Waiting {waitingAge(thread.updatedAt)}
                        </span>
                      )}
                      <time className="ml-auto text-right text-[10px] text-slate-600" dateTime={thread.updatedAt}>
                        {new Date(thread.updatedAt).toLocaleString()}
                      </time>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className={`${showConversationOnMobile ? "flex" : "hidden lg:flex"} min-w-0 flex-col`} aria-label="Selected support conversation">
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
              <MessageCircle className="h-9 w-9" />
              <p className="mt-3 text-sm">Select a conversation to read and reply.</p>
            </div>
          ) : detailLoading && !detail ? (
            <div className="flex flex-1 justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-blue-400" /></div>
          ) : detailError && !detail ? (
            <div role="alert" className="p-6 text-sm text-red-300">{detailError}</div>
          ) : (
            <>
              <header className="border-b border-slate-800 p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowConversationOnMobile(false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:text-white lg:hidden"
                    aria-label="Back to all live tickets"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Inbox
                  </button>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-900/60 text-blue-200">
                    <ArrowDownLeft className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold text-white">{selected?.workerName ?? "Worker"}</h2>
                    <p className="truncate text-xs text-slate-500">{selected?.workerEmail}</p>
                    <p className="mt-1 text-[10px] font-medium text-blue-300">UID: {selected?.workerUid}</p>
                  </div>
                  <span className={`ml-auto shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${selected?.status === "open" ? "bg-amber-900/50 text-amber-300" : selected?.status === "resolved" ? "bg-slate-700 text-slate-300" : "bg-emerald-900/50 text-emerald-300"}`}>
                    {statusLabel(selected?.status)}
                  </span>
                </div>
                {selected?.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => void resolveThread()}
                    disabled={resolving}
                    className="mt-4 inline-flex items-center rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-emerald-600 hover:text-emerald-300 disabled:opacity-50"
                  >
                    {resolving ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-2 h-3.5 w-3.5" />}
                    Mark resolved
                  </button>
                )}
              </header>
              <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" aria-live="polite">
                {detail?.messages.map((message: SupportMessage) => <MessageRow key={message.id} message={message} workerName={detail.thread.workerName} />)}
                {!detail?.messages.length && <p className="py-10 text-center text-sm text-slate-500">No messages in this conversation yet.</p>}
              </div>
              {selected?.status === "resolved" && (
                <p className="border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
                  This conversation is resolved. A new worker message will reopen it.
                </p>
              )}
              <form onSubmit={sendReply} className="border-t border-slate-800 p-3 sm:p-4">
                <label htmlFor="support-reply" className="sr-only">Reply to worker</label>
                <textarea
                  id="support-reply"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={5000}
                  rows={3}
                  placeholder="Write a reply…"
                  disabled={sending}
                  className="w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">{body.length.toLocaleString()} / 5,000</span>
                  <button type="submit" disabled={!body.trim() || sending} className="flex items-center rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                    {sending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-2 h-3.5 w-3.5" />}
                    Send reply
                  </button>
                </div>
                {sendError && <p role="alert" className="mt-2 text-sm text-red-300">{sendError}</p>}
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

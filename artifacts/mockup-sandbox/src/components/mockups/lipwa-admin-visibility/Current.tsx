import "./_group.css";
import { BookOpen, CheckCircle2, Clock3, Coins, RefreshCw, ShieldCheck } from "lucide-react";

const adminLinks = ["Overview", "Users", "Tasks", "Task bids", "Work review", "Audit log", "Withdrawals", "KYC", "Analytics"];
const tabs = ["Task library", "Review queue", "Live tasks", "Review work", "Licensed feeds"];
const metrics = [
  { label: "Original task templates", value: "37", detail: "1 task currently live", icon: BookOpen },
  { label: "Work awaiting review", value: "0", detail: "Worker submissions needing a decision", icon: Clock3 },
  { label: "Approved submissions", value: "0", detail: "Rewards credited after review", icon: CheckCircle2 },
  { label: "Active task budgets", value: "$0.00", detail: "Configured platform-funded caps", icon: Coins },
];

function Metric({ label, value, detail, icon: Icon }: (typeof metrics)[number]) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold text-slate-400">{label}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-green-900/40 text-green-400"><Icon className="h-4 w-4" /></span>
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-white">{value}</p>
      <p className="mt-1 truncate text-[11px] text-slate-500">{detail}</p>
    </div>
  );
}

export function Current() {
  return (
    <div className="min-h-screen bg-[#f8f6ef] text-[#213a34]">
      <header className="flex h-16 items-center gap-3 border-b border-[#e4dece] bg-[#fdfcf8] px-4">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#2c745e] font-bold text-white">L</span>
        <strong className="text-sm">Lipwa Tasks</strong>
      </header>
      <nav aria-label="Admin navigation" className="flex gap-2 overflow-x-auto border-b border-[#e4dece] bg-[#fdfcf8] px-3 py-2">
        {adminLinks.map((label, index) => <span key={label} className={`shrink-0 rounded-md px-3 py-2 text-xs ${index === 2 ? "bg-[#2c745e] text-white" : "text-slate-500"}`}>{label}</span>)}
      </nav>
      <main className="space-y-5 p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-md bg-green-900/40 px-2 py-1 text-[10px] font-bold uppercase tracking-[.12em] text-green-400"><ShieldCheck className="h-3 w-3" /> Admin workspace</div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Tasks &amp; work</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">Choose an original task, review it, set its platform-funded budget, and post it.</p>
          </div>
          <div className="flex w-full gap-2">
            <button className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-white px-3 text-xs font-semibold text-slate-400"><RefreshCw className="h-4 w-4" /> Refresh</button>
            <button className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white"><BookOpen className="h-4 w-4" /> Task library</button>
          </div>
        </div>
        <section className="grid grid-cols-2 gap-3" aria-label="Task overview">
          {metrics.map((metric) => <Metric key={metric.label} {...metric} />)}
        </section>
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-white shadow-sm">
          <div role="tablist" aria-label="Task management sections" className="flex gap-1 overflow-x-auto border-b border-slate-800 px-3">
            {tabs.map((label, index) => <span key={label} role="tab" aria-selected={index === 0} className={`shrink-0 px-3 py-4 text-xs font-bold ${index === 0 ? "text-green-400" : "text-slate-400"}`}>{label}</span>)}
          </div>
          <div className="flex items-center justify-between gap-2 px-4 py-4">
            <h2 className="text-sm font-bold">Task library</h2>
            <span className="rounded-full bg-green-50 px-3 py-1 text-[10px] font-semibold text-green-800">37 ready to publish</span>
          </div>
          <p className="px-4 pb-5 text-xs leading-5 text-slate-500">Original templates stay in the library until they are reviewed and published.</p>
        </section>
      </main>
    </div>
  );
}

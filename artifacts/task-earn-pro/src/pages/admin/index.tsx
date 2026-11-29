import { useAdminGetAnalytics, useAdminGetTransactions, type AdminTransaction } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "wouter";
import { Users, CheckSquare, Wallet2, BarChart3, Loader2, TrendingUp, Clock, AlertCircle, ShieldCheck, ClipboardCheck, Headset, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { motion } from "framer-motion";

const formatUsd = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount) || 0);

const STATUS_STYLES: Record<string, string> = {
  completed: "bg-emerald-100 text-emerald-800",
  pending: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-800",
};

function FinancialActivity({
  title,
  kind,
  transactions,
  loading,
  error,
  onRetry,
}: {
  title: string;
  kind: "deposit" | "withdrawal";
  transactions: AdminTransaction[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const Icon = kind === "deposit" ? ArrowDownLeft : ArrowUpRight;
  return (
    <Card className="min-w-0 border-border">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className={`h-4 w-4 ${kind === "deposit" ? "text-emerald-700" : "text-blue-700"}`} />
          {title}
        </CardTitle>
        {kind === "withdrawal" && <Link href="/admin/withdrawals" className="text-xs font-medium text-primary hover:underline">See all</Link>}
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <p className="py-5 text-center text-sm text-muted-foreground">Loading transactions…</p>
        ) : error ? (
          <div className="py-4 text-center">
            <p className="text-sm text-muted-foreground">Could not load transactions.</p>
            <button onClick={onRetry} className="mt-2 min-h-11 rounded-lg px-3 text-sm font-semibold text-primary hover:underline">Retry</button>
          </div>
        ) : transactions?.length ? (
          <ul className="divide-y divide-border">
            {transactions.map(transaction => (
              <li key={`${transaction.type}-${transaction.id}`} className="flex min-w-0 items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{transaction.userName}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {transaction.method || "Wallet"} · {new Date(transaction.createdAt).toLocaleString()}
                  </p>
                  <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_STYLES[transaction.status] ?? "bg-muted text-muted-foreground"}`}>
                    {transaction.status}
                  </span>
                </div>
                <p className="shrink-0 text-sm font-bold">{formatUsd(transaction.amount)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-5 text-center text-sm text-muted-foreground">
            No {kind === "deposit" ? "deposits" : "withdrawals"} recorded yet.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminDashboard() {
  const { data: analytics, isLoading } = useAdminGetAnalytics();
  const transactionsQuery = useAdminGetTransactions();

  if (isLoading || !analytics) {
    return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  const chartData = [
    { name: "Deposits", amount: analytics.totalDepositsAmount },
    { name: "Withdrawals", amount: analytics.totalWithdrawalsAmount },
  ];

  const tiles = [
    { label: "Total Users", value: analytics.totalUsers, icon: <Users className="w-5 h-5 text-primary" />, link: "/admin/users" },
    { label: "Active Users", value: analytics.activeUsers, icon: <TrendingUp className="w-5 h-5 text-green-500" />, link: "/admin/users" },
    { label: "Tasks Completed", value: analytics.totalTasksCompleted, icon: <CheckSquare className="w-5 h-5 text-blue-400" />, link: "/admin/tasks" },
    { label: "Total Paid Out", value: `$${analytics.totalEarningsPaid.toFixed(2)}`, icon: <Wallet2 className="w-5 h-5 text-yellow-500" />, link: "/admin/withdrawals" },
    { label: "Pending Withdrawals", value: analytics.pendingWithdrawals, icon: <Clock className="w-5 h-5 text-red-400" />, link: "/admin/withdrawals" },
    { label: "Deposits Received", value: formatUsd(analytics.totalDepositsAmount), icon: <ArrowDownLeft className="w-5 h-5 text-emerald-700" />, link: "/admin/analytics" },
    { label: "Withdrawals Paid", value: formatUsd(analytics.totalWithdrawalsAmount), icon: <ArrowUpRight className="w-5 h-5 text-blue-700" />, link: "/admin/withdrawals" },
    { label: "Revenue This Month", value: `$${analytics.revenueThisMonth.toFixed(2)}`, icon: <BarChart3 className="w-5 h-5 text-purple-500" />, link: "/admin/analytics" },
    { label: "New Users This Month", value: analytics.newUsersThisMonth, icon: <Users className="w-5 h-5 text-teal-500" />, link: "/admin/users" },
    { label: "Total Withdrawals", value: analytics.totalWithdrawals, icon: <AlertCircle className="w-5 h-5 text-orange-500" />, link: "/admin/withdrawals" },
    { label: "KYC Verifications", value: "Manage", icon: <ShieldCheck className="w-5 h-5 text-emerald-500" />, link: "/admin/kyc" },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
          <p className="text-muted-foreground mt-1">Platform overview and management</p>
        </div>
        <Link
          href="/admin/support"
          data-testid="admin-support-dashboard-link"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Headset className="h-4 w-4" />
          Support tickets
        </Link>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {tiles.map(({ label, value, icon, link }, idx) => (
          <motion.div key={label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.05 }}>
            <Link href={link}>
              <Card className="border-border hover:border-primary/30 cursor-pointer transition-colors">
                <CardContent className="pt-5 pb-4">
                  <div className="flex items-start justify-between mb-2">
                    <span className="text-xs text-muted-foreground">{label}</span>
                    <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center">{icon}</div>
                  </div>
                  <div className="text-2xl font-bold">{value}</div>
                </CardContent>
              </Card>
            </Link>
          </motion.div>
        ))}
      </div>

      <Card className="border-border">
        <CardHeader><CardTitle>Deposits and withdrawals</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(value: number) => `$${value}`} stroke="hsl(var(--muted-foreground))" />
              <Tooltip formatter={(value) => [formatUsd(Number(value)), "Amount"]} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
              <Bar dataKey="amount" fill="hsl(151,55%,32%)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <FinancialActivity
          title="Recent deposits"
          kind="deposit"
          transactions={transactionsQuery.data?.deposits}
          loading={transactionsQuery.isLoading}
          error={transactionsQuery.isError}
          onRetry={() => { void transactionsQuery.refetch(); }}
        />
        <FinancialActivity
          title="Recent withdrawals"
          kind="withdrawal"
          transactions={transactionsQuery.data?.withdrawals}
          loading={transactionsQuery.isLoading}
          error={transactionsQuery.isError}
          onRetry={() => { void transactionsQuery.refetch(); }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Manage Users", href: "/admin/users", icon: <Users className="w-6 h-6 text-primary" /> },
          { label: "Manage Tasks", href: "/admin/tasks", icon: <CheckSquare className="w-6 h-6 text-blue-400" /> },
          { label: "Review Work", href: "/admin/task-submissions", icon: <ClipboardCheck className="w-6 h-6 text-green-500" /> },
          { label: "Withdrawals", href: "/admin/withdrawals", icon: <Wallet2 className="w-6 h-6 text-yellow-500" /> },
          { label: "Analytics", href: "/admin/analytics", icon: <BarChart3 className="w-6 h-6 text-purple-500" /> },
        ].map(({ label, href, icon }) => (
          <Link key={label} href={href}>
            <Card className="border-border hover:border-primary/30 cursor-pointer transition-colors text-center">
              <CardContent className="pt-5 pb-4 flex flex-col items-center gap-2">
                {icon}
                <span className="text-sm font-medium">{label}</span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

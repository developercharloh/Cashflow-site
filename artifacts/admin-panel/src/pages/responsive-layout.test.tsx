import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { AppLayout } from "../../../task-earn-pro/src/components/layout";
import AdminDashboard from "../../../task-earn-pro/src/pages/admin";
import Dashboard from "./dashboard";
import Tasks from "./tasks";

const dashboardAnalytics = {
  totalUsers: 128,
  totalTasks: 42,
  totalEarningsPaid: 9876.54,
  pendingWithdrawals: 7,
  revenueThisMonth: 123456789.12,
  newUsersThisMonth: 12,
  totalWithdrawals: 19,
  activeUsers: 85,
};

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, name: "Admin", email: "admin@example.com", isAdmin: true },
    isLoading: false,
  }),
}));

vi.mock("@workspace/api-client-react", () => ({
  useAdminGetAnalytics: () => ({
    data: {
      totalUsers: 128,
      activeUsers: 85,
      totalTasksCompleted: 42,
      totalEarningsPaid: 9876.54,
      totalWithdrawals: 19,
      pendingWithdrawals: 7,
      revenueThisMonth: 123456789.12,
      newUsersThisMonth: 12,
      totalDepositsAmount: 1540,
      totalWithdrawalsAmount: 625.5,
    },
    isLoading: false,
  }),
  useAdminGetTransactions: () => ({
    data: {
      deposits: [{
        id: 11,
        userId: 21,
        userName: "Deposit User Example",
        type: "deposit",
        amount: 12.5,
        status: "completed",
        method: "mpesa",
        description: "M-Pesa deposit",
        createdAt: "2026-11-27T12:00:00.000Z",
      }],
      withdrawals: [{
        id: 12,
        userId: 22,
        userName: "Withdrawal User Example",
        type: "withdrawal",
        amount: 8,
        status: "pending",
        method: "mpesa",
        description: "Withdrawal request",
        createdAt: "2026-11-27T13:00:00.000Z",
      }],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("recharts", () => ({
  BarChart: () => null,
  Bar: () => null,
  CartesianGrid: () => null,
  ResponsiveContainer: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

vi.mock("../api", () => ({
  get: vi.fn(async (path: string) => {
    if (path === "/admin/analytics") return dashboardAnalytics;
    if (path === "/admin/users") {
      return [{
        id: 1,
        name: "Recent Admin Test User",
        email: "recent-user@example.com",
        balance: 23.5,
        totalEarned: 56.75,
        level: 2,
        createdAt: "2026-11-25T12:00:00.000Z",
        isBanned: false,
      }];
    }
    return [];
  }),
  post: vi.fn(async () => ({})),
  patch: vi.fn(async () => ({})),
  del: vi.fn(async () => ({})),
}));

const phoneWidth = 375;

function setPhoneViewport() {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: phoneWidth,
  });
  window.dispatchEvent(new Event("resize"));
}

beforeEach(setPhoneViewport);
afterEach(cleanup);

describe("admin controls at phone width", () => {
  it("shows deposits and withdrawals with the account names", () => {
    render(<AdminDashboard />);

    expect(screen.getByText("Deposits and withdrawals")).toBeTruthy();
    expect(screen.getByText("Deposits Received")).toBeTruthy();
    expect(screen.getByText("Withdrawals Paid")).toBeTruthy();
    expect(screen.getByText("Recent deposits")).toBeTruthy();
    expect(screen.getByText("Deposit User Example")).toBeTruthy();
    expect(screen.getByText("Recent withdrawals")).toBeTruthy();
    expect(screen.getByText("Withdrawal User Example")).toBeTruthy();
  });

  it("keeps dashboard summaries visible and confines the recent-users table at 375px", async () => {
    render(<Dashboard />);

    const dashboard = await screen.findByTestId("admin-dashboard");
    const summaryGrid = screen.getByTestId("dashboard-summary-grid");
    const statCards = within(summaryGrid).getAllByTestId("dashboard-stat-card");
    const expectedStats = [
      ["Total Users", "128"],
      ["Total Tasks", "42"],
      ["Total Paid Out", "$9876.54"],
      ["Pending Withdrawals", "7"],
      ["Revenue This Month", "$123456789.12"],
      ["Total Withdrawals", "19"],
      ["Active Users", "85"],
      ["New Users (Month)", "12"],
    ];

    expect(window.innerWidth).toBe(phoneWidth);
    expect(dashboard.className).toContain("min-w-0");
    expect(dashboard.className).not.toMatch(/overflow-x-(auto|scroll)/);
    expect(summaryGrid.className).toContain("grid-cols-2");
    expect(summaryGrid.className).toContain("min-w-0");
    expect(summaryGrid.className).not.toMatch(/overflow-x-(auto|scroll)/);
    expect(statCards).toHaveLength(expectedStats.length);

    for (const [label, value] of expectedStats) {
      const labelElement = within(dashboard).getByText(label);
      const card = labelElement.closest('[data-testid="dashboard-stat-card"]');
      expect(card).not.toBeNull();
      expect(card?.textContent).toContain(value);
      expect(card?.className).toContain("min-w-0");
      expect(card?.querySelector("p")?.className).toContain("break-words");
    }

    const recentUsers = screen.getByText("Recent Users").closest("div.rounded-2xl");
    expect(recentUsers).not.toBeNull();
    const tableScroller = recentUsers?.querySelector(".overflow-x-auto");
    expect(tableScroller).not.toBeNull();
    expect(tableScroller?.querySelector("table")).not.toBeNull();
    expect(dashboard.querySelectorAll(".overflow-x-auto")).toHaveLength(1);
    expect(within(tableScroller as HTMLElement).getByText("Recent Admin Test User")).toBeTruthy();
    for (const heading of ["User", "Level", "Balance", "Total Earned", "Joined"]) {
      expect(within(tableScroller as HTMLElement).getByText(heading)).toBeTruthy();
    }
  });

  it("keeps every admin destination visible in the responsive navigation", () => {
    const location = memoryLocation({ path: "/admin/tasks", record: true });
    render(
      <Router hook={location.hook}>
        <AppLayout>
          <h1>Admin tasks</h1>
        </AppLayout>
      </Router>,
    );

    const navigation = screen.getByRole("navigation", { name: "Admin navigation" });
    const expectedDestinations = [
      ["Overview", "/admin"],
      ["Users", "/admin/users"],
      ["Tasks", "/admin/tasks"],
      ["Task bids", "/admin/task-bids"],
      ["Work review", "/admin/task-submissions"],
      ["Audit log", "/admin/audit-log"],
      ["Withdrawals", "/admin/withdrawals"],
      ["KYC", "/admin/kyc"],
      ["Analytics", "/admin/analytics"],
      ["Support Bot", "/admin/support-bot"],
    ] as const;

    expect(window.innerWidth).toBe(phoneWidth);
    const navigationGrid = navigation.querySelector(":scope > div");
    expect(navigationGrid?.className).toContain("grid-cols-3");
    expect(navigation.className).not.toMatch(/overflow-x-(auto|scroll)/);
    expect(navigationGrid?.className).not.toMatch(/overflow-x-(auto|scroll)/);

    for (const [label, href] of expectedDestinations) {
      const link = within(navigation).getByRole("link", { name: label });
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("hidden")).toBeNull();
    }

    expect(within(navigation).getByRole("link", { name: "Tasks" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(navigation).getByRole("link", { name: "Work review" }));
    expect(location.history.at(-1)).toBe("/admin/task-submissions");
  });

  it("keeps task metrics and all tabs available and switchable without a wide tab strip", async () => {
    render(<Tasks />);

    const tablist = await screen.findByRole("tablist", { name: "Task management sections" });
    expect(window.innerWidth).toBe(phoneWidth);
    expect(screen.getByText("Original task templates")).toBeTruthy();
    expect(screen.getByText("Work awaiting review")).toBeTruthy();
    expect(screen.getByText("Approved submissions")).toBeTruthy();
    expect(screen.getByText("Active task budgets")).toBeTruthy();
    expect(tablist.className).toContain("grid-cols-2");
    expect(tablist.className).not.toMatch(/overflow-x-(auto|scroll)/);

    const tabLabels = ["Task library", "Review queue", "Live tasks", "Review work", "Licensed feeds"];
    for (const label of tabLabels) {
      const tab = within(tablist).getByRole("tab", { name: new RegExp(label) });
      expect(tab.getAttribute("hidden")).toBeNull();
      expect(tab.className).toContain("min-w-0");
      expect(tab.className).toContain("min-h-11");
    }

    const reviewQueueTab = within(tablist).getByRole("tab", { name: /Review queue/ });
    fireEvent.click(reviewQueueTab);
    expect(reviewQueueTab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("No licensed feed connected")).toBeTruthy();

    const feedsTab = within(tablist).getByRole("tab", { name: /Licensed feeds/ });
    fireEvent.click(feedsTab);
    expect(feedsTab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("No task feed connected")).toBeTruthy();
  });
});

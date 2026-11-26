import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { AppLayout } from "../../../task-earn-pro/src/components/layout";
import Tasks from "./tasks";

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, name: "Admin", email: "admin@example.com", isAdmin: true },
    isLoading: false,
  }),
}));

vi.mock("../api", () => ({
  get: vi.fn(async () => []),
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

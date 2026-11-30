import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SupportPage from "./support";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  getBlob: vi.fn(),
  post: vi.fn(),
}));

vi.mock("../api", () => ({
  get: mocks.get,
  getBlob: mocks.getBlob,
  post: mocks.post,
}));

const thread = {
  id: 12,
  workerId: 7,
  workerUid: "QZ4KM89P2X",
  workerName: "Charles Worker",
  workerEmail: "worker@example.test",
  status: "open" as const,
  latestMessage: "I need help with my account.",
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:05:00.000Z",
};

const detail = {
  thread,
  messages: [{
    id: 42,
    threadId: thread.id,
    authorType: "worker" as const,
    body: "I need help with my account.",
    images: [],
    createdAt: "2026-11-30T10:05:00.000Z",
  }],
};

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  mocks.get.mockImplementation(async (path: string) => {
    if (path.startsWith("/admin/support/threads?status=active")) return [thread];
    if (path === `/admin/support/threads/${thread.id}`) return detail;
    return [];
  });
  mocks.getBlob.mockResolvedValue(new Blob());
  mocks.post.mockResolvedValue(detail);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("admin support inbox", () => {
  it("opens the selected user's conversation on mobile and labels replies by account", async () => {
    render(<SupportPage />);

    const ticket = await screen.findByRole("button", { name: /Charles Worker/ });
    expect(mocks.get).toHaveBeenCalledWith("/admin/support/threads?status=active");
    expect(screen.getAllByText("UID: QZ4KM89P2X").length).toBeGreaterThan(0);

    fireEvent.click(ticket);

    const inbox = screen.getByRole("complementary", { name: "Support conversations" });
    const conversation = screen.getByRole("region", { name: "Selected support conversation" });
    expect(inbox.className).toContain("hidden");
    expect(conversation.className).toContain("flex");
    expect(await screen.findByRole("button", { name: "Back to all live tickets" })).toBeTruthy();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(`/admin/support/threads/${thread.id}`));
    await waitFor(() => expect(within(conversation).getByText("I need help with my account.")).toBeTruthy());
    expect(screen.getByRole("heading", { name: "Charles Worker" })).toBeTruthy();
    expect(screen.getAllByText("worker@example.test").length).toBeGreaterThan(1);
    expect(screen.getAllByText("UID: QZ4KM89P2X").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Charles Worker").length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole("button", { name: "Back to all live tickets" }));
    expect(inbox.className).not.toContain("hidden");
  });

  it("sends a reply only to the selected support thread", async () => {
    render(<SupportPage />);

    fireEvent.click(await screen.findByRole("button", { name: /Charles Worker/ }));
    const reply = await screen.findByRole("textbox", { name: "Reply to worker" });
    fireEvent.change(reply, { target: { value: "I will check this for you." } });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));

    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith(
        "/admin/support/threads/12/messages",
        { body: "I will check this for you." },
      );
    });
  });

  it("searches by identity and opens the exact matching conversation", async () => {
    render(<SupportPage />);
    const search = screen.getByRole("searchbox", { name: "Search by worker name, email, or UID" });

    fireEvent.change(search, { target: { value: "worker@exa" } });

    await waitFor(() => {
      expect(mocks.get).toHaveBeenCalledWith(
        "/admin/support/threads?status=active&search=worker%40exa",
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: /Charles Worker/ }));

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(`/admin/support/threads/${thread.id}`));
    expect(screen.getByRole("heading", { name: "Charles Worker" })).toBeTruthy();
    expect(screen.getAllByText("worker@example.test").length).toBeGreaterThan(1);
    expect(screen.getAllByText("UID: QZ4KM89P2X").length).toBeGreaterThan(1);
  });

  it("shows empty search results and restores conversations when cleared", async () => {
    mocks.get.mockImplementation(async (path: string) => {
      if (path.includes("search=missing")) return [];
      if (path.startsWith("/admin/support/threads?status=active")) return [thread];
      if (path === `/admin/support/threads/${thread.id}`) return detail;
      return [];
    });
    render(<SupportPage />);
    const search = screen.getByRole("searchbox", { name: "Search by worker name, email, or UID" });

    fireEvent.change(search, { target: { value: "missing" } });

    expect((await screen.findByTestId("empty-support-search")).textContent)
      .toContain("No conversations found for “missing”.");
    fireEvent.click(screen.getByRole("button", { name: "Clear support search" }));

    expect(await screen.findByRole("button", { name: /Charles Worker/ })).toBeTruthy();
    expect((search as HTMLInputElement).value).toBe("");
  });
});

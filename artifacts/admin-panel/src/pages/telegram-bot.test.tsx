import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TelegramBotPage from "./telegram-bot";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  del: vi.fn(),
}));

vi.mock("../api", () => mocks);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.get.mockResolvedValue({
    configured: false,
    botName: null,
    chatConnected: false,
    serverTokenAvailable: true,
  });
  mocks.post.mockImplementation(async (path: string) => {
    if (path === "/admin/telegram/configure") {
      return {
        configured: true,
        botName: "LipwaAlertsBot",
        chatConnected: false,
        serverTokenAvailable: true,
      };
    }
    if (path === "/admin/telegram/private-link") {
      return {
        botName: "LipwaAlertsBot",
        deepLink: "https://t.me/LipwaAlertsBot?start=one-time-code",
      };
    }
    if (path === "/admin/telegram/connect-private-chat") {
      return {
        configured: true,
        botName: "LipwaAlertsBot",
        chatConnected: true,
        serverTokenAvailable: true,
      };
    }
    if (path === "/admin/telegram/test") return { sent: true };
    throw new Error(`Unexpected request: ${path}`);
  });
});

describe("admin Telegram bot settings", () => {
  it("uses the stored server token and links a private chat", async () => {
    render(<TelegramBotPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Use saved server token" }));

    const privateLink = await screen.findByRole("link", { name: /Open private bot/ });
    expect(privateLink.getAttribute("href")).toBe("https://t.me/LipwaAlertsBot?start=one-time-code");
    expect(screen.getByText(/linked private chat/i)).toBeTruthy();
    expect(screen.getByTestId("telegram-event-new-signups")).toBeTruthy();
    expect(screen.getByTestId("telegram-event-confirmed-top-ups")).toBeTruthy();
    expect(screen.getByTestId("telegram-event-withdrawal-requests")).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/configure", {});
  });

  it("supports a one-time private connection check and a test message", async () => {
    render(<TelegramBotPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Use saved server token" }));

    fireEvent.click(await screen.findByRole("button", { name: "Check private chat" }));
    await waitFor(() => expect(screen.getByTestId("telegram-connection-status").textContent).toContain("Connected"));

    fireEvent.click(screen.getByRole("button", { name: "Send test message" }));
    expect(await screen.findByText("Test message sent to your private Telegram chat.")).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/test", {});
  });

  it("clears the token field after secure server-side configuration", async () => {
    mocks.get.mockResolvedValue({
      configured: false,
      botName: null,
      chatConnected: false,
      serverTokenAvailable: false,
    });
    render(<TelegramBotPage />);

    const input = await screen.findByTestId("input-telegram-token") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "test-token-entered-in-settings" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and save bot" }));

    await screen.findByRole("link", { name: /Open private bot/ });
    fireEvent.click(screen.getByTestId("button-telegram-change-token"));
    expect((screen.getByTestId("input-telegram-token") as HTMLInputElement).value).toBe("");
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/configure", {
      botToken: "test-token-entered-in-settings",
    });
  });
});

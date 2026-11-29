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
    lastSuccessfulDeliveryAt: null,
    lastFailedDeliveryAt: null,
    lastFailureReason: null,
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
    if (path === "/admin/telegram/test") return {
      sent: true,
      lastSuccessfulDeliveryAt: "2026-11-29T12:00:00.000Z",
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
    };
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
    expect(screen.getByTestId("telegram-event-kyc-requests")).toBeTruthy();
    expect(screen.getByTestId("telegram-event-confirmed-top-ups")).toBeTruthy();
    expect(screen.getByTestId("telegram-event-withdrawal-requests")).toBeTruthy();
    expect(screen.getByTestId("telegram-event-new-signups").textContent).toContain("👤 New user signup");
    expect(screen.getByTestId("telegram-event-kyc-requests").textContent).toContain("🪪 New KYC request");
    expect(screen.getByTestId("telegram-event-confirmed-top-ups").textContent).toContain("✅ Wallet top-up confirmed");
    expect(screen.getByTestId("telegram-event-withdrawal-requests").textContent).toContain("💸 Withdrawal requested");
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/configure", {});
  });

  it("supports a one-time private connection check and a test message", async () => {
    render(<TelegramBotPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Use saved server token" }));

    fireEvent.click(await screen.findByRole("button", { name: "Check private chat" }));
    await waitFor(() => expect(screen.getByTestId("telegram-connection-status").textContent).toContain("Connected"));

    fireEvent.click(screen.getByRole("button", { name: "Send test message" }));
    expect(await screen.findByText("Test message sent to your private Telegram chat.")).toBeTruthy();
    expect(screen.getByTestId("telegram-last-success").textContent).not.toContain("Not recorded");
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/test", {});
  });

  it("shows fresh-link success beside the action", async () => {
    mocks.get.mockResolvedValue({
      configured: true,
      botName: "LipwaAlertsBot",
      chatConnected: false,
      serverTokenAvailable: true,
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
    });
    render(<TelegramBotPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Create private connection link" }));
    await screen.findByRole("link", { name: /Open private bot/ });
    fireEvent.click(screen.getByRole("button", { name: "Create a new link" }));

    expect((await screen.findByTestId("telegram-link-feedback")).textContent).toContain("expires in 10 minutes");
    expect(mocks.post).toHaveBeenCalledWith("/admin/telegram/private-link", {});
  });

  it("shows fresh-link failures beside the action", async () => {
    mocks.get.mockResolvedValue({
      configured: true,
      botName: "LipwaAlertsBot",
      chatConnected: false,
      serverTokenAvailable: true,
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
    });
    mocks.post.mockImplementation(async (path: string) => {
      if (path === "/admin/telegram/private-link") {
        throw new Error(JSON.stringify({ error: "Could not create the private Telegram link." }));
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    render(<TelegramBotPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Create private connection link" }));

    expect((await screen.findByTestId("telegram-link-feedback")).textContent).toContain(
      "Could not create the private Telegram link.",
    );
  });

  it("shows a safe failure reason and records the failed test immediately", async () => {
    mocks.get.mockResolvedValue({
      configured: true,
      botName: "LipwaAlertsBot",
      chatConnected: true,
      serverTokenAvailable: true,
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
    });
    mocks.post.mockImplementation(async (path: string) => {
      if (path === "/admin/telegram/test") {
        return {
          sent: false,
          lastSuccessfulDeliveryAt: null,
          lastFailedDeliveryAt: "2026-11-29T12:00:00.000Z",
          lastFailureReason: "delivery_rejected",
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    render(<TelegramBotPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Send test message" }));

    expect(await screen.findByText("Telegram could not deliver the test message.")).toBeTruthy();
    expect(screen.getByTestId("telegram-last-failure").textContent).toContain("Telegram rejected the alert.");
    expect(screen.getByTestId("telegram-last-failure").textContent).not.toContain("987654321");
  });

  it("clears the token field after secure server-side configuration", async () => {
    mocks.get.mockResolvedValue({
      configured: false,
      botName: null,
      chatConnected: false,
      serverTokenAvailable: false,
      lastSuccessfulDeliveryAt: null,
      lastFailedDeliveryAt: null,
      lastFailureReason: null,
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

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("@/hooks/use-auth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    user: { id: 1, name: "Admin User", email: "admin@example.test", isAdmin: true },
    isLoading: false,
    logout: vi.fn(),
    setToken: vi.fn(),
  }),
}));

vi.mock("./pages/support", () => ({
  default: () => <h1>Admin support inbox route</h1>,
}));

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("admin support route", () => {
  it("renders the admin inbox instead of the user's contact-support page", () => {
    window.history.replaceState({}, "", "/support");
    render(<App />);

    expect(screen.getByRole("heading", { name: "Admin support inbox route" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Contact support" })).toBeNull();
  });
});

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import Layout from "./layout";

vi.mock("../contexts/auth", () => ({
  useAuth: () => ({
    user: { name: "Admin User", email: "admin@example.test" },
    logout: vi.fn(),
  }),
}));

afterEach(cleanup);

describe("admin navigation", () => {
  it("provides a direct Support inbox link", () => {
    const location = memoryLocation({ path: "/support", record: true });
    render(
      <Router hook={location.hook}>
        <Layout><h1>Support inbox</h1></Layout>
      </Router>,
    );

    expect(screen.getByRole("link", { name: "Support inbox" }).getAttribute("href")).toBe("/support");
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupportMessageImages } from "@/components/support-message-images";

let originalCreateObjectUrl: PropertyDescriptor | undefined;

beforeEach(() => {
  originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:private-support-image"),
  });
});

afterEach(() => {
  cleanup();
  if (originalCreateObjectUrl) {
    Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrl);
  } else {
    Reflect.deleteProperty(URL, "createObjectURL");
  }
});

describe("support message image viewing", () => {
  it("loads a private thumbnail and opens the full-size image viewer", async () => {
    const fetchImage = vi.fn(async () => new Blob(["image"], { type: "image/jpeg" }));
    render(<SupportMessageImages messageId={42} images={[{ index: 0 }]} fetchImage={fetchImage} />);

    const thumbnail = await screen.findByRole("img", { name: "Support attachment 1" });
    expect(thumbnail.getAttribute("src")).toBe("blob:private-support-image");
    expect(fetchImage).toHaveBeenCalledWith(42, 0);

    fireEvent.click(screen.getByRole("button", { name: "View attached image 1" }));
    expect(screen.getByRole("dialog", { name: "View support image" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Full-size support attachment" }).getAttribute("src"))
      .toBe("blob:private-support-image");
  });
});

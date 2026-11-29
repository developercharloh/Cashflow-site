import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "./index.css";

type ContrastSample = {
  page: string;
  text: string;
  className: string;
  background?: string;
};

const samples: ContrastSample[] = [
  { page: "dashboard", text: "Platform overview", className: "text-white", background: "#fdfcf8" },
  { page: "dashboard", text: "Total users", className: "text-slate-400", background: "#fdfcf8" },
  { page: "tasks", text: "Approved task", className: "bg-green-900/40 text-green-400" },
  { page: "tasks", text: "Pending task", className: "bg-yellow-900/40 text-yellow-400" },
  { page: "tasks", text: "Licensed task", className: "bg-blue-900/40 text-blue-400" },
  { page: "users", text: "Banned", className: "bg-red-900/40 text-red-400" },
  { page: "users", text: "Administrator", className: "bg-purple-900/50 text-purple-300" },
  { page: "withdrawals", text: "Pending withdrawal", className: "bg-yellow-900/40 text-yellow-400" },
  { page: "withdrawals", text: "Completed withdrawal", className: "bg-green-900/40 text-green-400" },
  { page: "kyc", text: "Rejected submission", className: "bg-red-900/40 text-red-400" },
  { page: "kyc", text: "Resubmission required", className: "bg-purple-900/40 text-purple-400" },
  { page: "kyc", text: "Cleanup warning", className: "bg-amber-950/20 text-amber-300" },
  { page: "tasks", text: "Add licensed feed", className: "bg-blue-600 text-white" },
];

function parseRgb(color: string): [number, number, number] | null {
  const match = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function luminance([red, green, blue]: [number, number, number]) {
  const linear = [red, green, blue].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(foreground: [number, number, number], background: [number, number, number]) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function formatRgb(color: [number, number, number]) {
  return `rgb(${color.map((channel) => Math.round(channel)).join(", ")})`;
}

afterEach(cleanup);

describe("admin theme text contrast", () => {
  it("does not apply a global spacing reset after Tailwind utilities", () => {
    const adminStyles = readFileSync("src/index.css", "utf8");
    expect(adminStyles).not.toMatch(/^\s*\*\s*\{[^}]*\b(?:margin|padding)\s*:/m);
  });

  it("keeps representative page labels, statuses, and controls at WCAG AA contrast", () => {
    const { container } = render(
      <div className="admin-theme">
        {samples.map((sample) => (
          <div
            key={`${sample.page}-${sample.text}`}
            data-page={sample.page}
            data-contrast-check
            className={sample.className}
            style={sample.background ? { backgroundColor: sample.background } : undefined}
          >
            {sample.text}
          </div>
        ))}
      </div>,
    );

    const checks = Array.from(container.querySelectorAll<HTMLElement>("[data-contrast-check]"));
    expect(checks).toHaveLength(samples.length);

    for (const element of checks) {
      const foreground = parseRgb(getComputedStyle(element).color);
      const background = parseRgb(getComputedStyle(element).backgroundColor);
      const label = element.textContent?.trim() || "(unlabeled text)";
      const page = element.dataset.page || "unknown admin page";

      expect(
        foreground,
        `Cannot determine text color for "${label}" on ${page} (${element.className})`,
      ).not.toBeNull();
      expect(
        background,
        `Cannot determine background color for "${label}" on ${page} (${element.className})`,
      ).not.toBeNull();

      const ratio = contrastRatio(foreground!, background!);
      expect(
        ratio,
        `Low contrast on ${page}: "${label}" uses ${formatRgb(foreground!)} on ${formatRgb(background!)} (${ratio.toFixed(2)}:1; needs 4.5:1)`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

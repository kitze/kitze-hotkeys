import { describe, expect, it } from "vitest";

import {
  detectPlatform,
  formatHotkeyDisplay,
  formatHotkeySteps,
  formatKeyToken,
  getDisplayKeys,
  isMacPlatform,
  splitShortcutTokens,
} from "../../core";

describe("detectPlatform & isMacPlatform", () => {
  it("detects macOS from userAgentData, platform, or userAgent", () => {
    expect(detectPlatform({ userAgentData: { platform: "macOS" } })).toBe("mac");
    expect(detectPlatform({ platform: "MacIntel" })).toBe("mac");
    expect(
      detectPlatform({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      }),
    ).toBe("mac");
    expect(detectPlatform({ platform: "iPad" })).toBe("mac");
    expect(isMacPlatform("mac")).toBe(true);
  });

  it("detects Windows and Linux platforms", () => {
    expect(detectPlatform({ userAgentData: { platform: "Windows" } })).toBe(
      "windows",
    );
    expect(detectPlatform({ platform: "Win32" })).toBe("windows");
    expect(detectPlatform({ platform: "Linux x86_64" })).toBe("linux");
    expect(detectPlatform({})).toBe("linux");
    expect(isMacPlatform("windows")).toBe(false);
    expect(isMacPlatform("linux")).toBe(false);
  });
});

describe("formatKeyToken", () => {
  it("formats macOS symbols and text styles", () => {
    expect(formatKeyToken("mod", { platform: "mac" })).toBe("⌘");
    expect(formatKeyToken("meta", { platform: "mac" })).toBe("⌘");
    expect(formatKeyToken("alt", { platform: "mac" })).toBe("⌥");
    expect(formatKeyToken("shift", { platform: "mac" })).toBe("⇧");
    expect(formatKeyToken("ctrl", { platform: "mac" })).toBe("⌃");
    expect(formatKeyToken("enter", { platform: "mac" })).toBe("↵");
    expect(formatKeyToken("escape", { platform: "mac" })).toBe("⎋");
    expect(formatKeyToken("backspace", { platform: "mac" })).toBe("⌫");
    expect(formatKeyToken("tab", { platform: "mac" })).toBe("⇥");
    expect(formatKeyToken("arrowup", { platform: "mac" })).toBe("↑");
    expect(formatKeyToken("down", { platform: "mac" })).toBe("↓");
    expect(formatKeyToken("left", { platform: "mac" })).toBe("←");
    expect(formatKeyToken("right", { platform: "mac" })).toBe("→");
    expect(formatKeyToken("k", { platform: "mac" })).toBe("K");
    expect(formatKeyToken("f12", { platform: "mac" })).toBe("F12");

    expect(formatKeyToken("mod", { platform: "mac", style: "text" })).toBe(
      "Cmd",
    );
    expect(formatKeyToken("alt", { platform: "mac", style: "text" })).toBe(
      "Option",
    );
    expect(formatKeyToken("enter", { platform: "mac", style: "text" })).toBe(
      "Enter",
    );
  });

  it("formats Windows and Linux tokens accurately", () => {
    expect(formatKeyToken("mod", { platform: "windows" })).toBe("Ctrl");
    expect(formatKeyToken("mod", { platform: "linux" })).toBe("Ctrl");
    expect(formatKeyToken("meta", { platform: "windows" })).toBe("Win");
    expect(formatKeyToken("meta", { platform: "linux" })).toBe("Super");
    expect(formatKeyToken("alt", { platform: "windows" })).toBe("Alt");
    expect(formatKeyToken("shift", { platform: "linux" })).toBe("Shift");
    expect(formatKeyToken("enter", { platform: "windows" })).toBe("Enter");
    expect(
      formatKeyToken("enter", { platform: "windows", style: "symbols" }),
    ).toBe("↵");
    expect(
      formatKeyToken("enter", { platform: "windows", style: "text" }),
    ).toBe("Enter");
    expect(formatKeyToken("enter", { platform: "linux" })).toBe("Enter");
    expect(
      formatKeyToken("enter", { platform: "linux", style: "symbols" }),
    ).toBe("↵");
    expect(formatKeyToken("escape", { platform: "linux" })).toBe("Esc");
    expect(formatKeyToken("space", { platform: "windows" })).toBe("Space");
    expect(formatKeyToken("⌘", { platform: "windows" })).toBe("⌘");
  });
});

describe("formatHotkeyDisplay & formatHotkeySteps", () => {
  it("formats combos differently for macOS vs Windows/Linux", () => {
    expect(formatHotkeyDisplay("mod+k", { platform: "mac" })).toBe("⌘K");
    expect(formatHotkeyDisplay("mod+k", { platform: "windows" })).toBe(
      "Ctrl+K",
    );
    expect(formatHotkeyDisplay("mod+k", { platform: "linux" })).toBe("Ctrl+K");

    expect(formatHotkeyDisplay("mod+shift+p", { platform: "mac" })).toBe("⇧⌘P");
    expect(formatHotkeyDisplay("mod+shift+p", { platform: "windows" })).toBe(
      "Ctrl+Shift+P",
    );
    expect(
      formatHotkeyDisplay("mod+k", { platform: "mac", separator: "+" }),
    ).toBe("⌘+K");
    expect(
      formatHotkeyDisplay("mod+k", { platform: "mac", style: "text" }),
    ).toBe("Cmd+K");
  });

  it("formats chord sequences and alias lists", () => {
    expect(formatHotkeyDisplay("g then h", { platform: "mac" })).toBe(
      "G then H",
    );
    expect(
      formatHotkeyDisplay("mod+k mod+s", {
        platform: "mac",
        sequenceSeparator: " → ",
      }),
    ).toBe("⌘K → ⌘S");
    expect(
      formatHotkeyDisplay(["mod+k", "ctrl+p"], {
        platform: "mac",
        all: true,
      }),
    ).toBe("⌘K / ⌃P");

    expect(formatHotkeySteps("g then h", { platform: "mac" })).toEqual([
      ["G"],
      ["H"],
    ]);
    expect(getDisplayKeys("mod+k", { platform: "windows" })).toEqual([
      "Ctrl",
      "K",
    ]);
    expect(getDisplayKeys("g then h", { platform: "mac" })).toEqual([
      "G",
      "then",
      "H",
    ]);
  });

  it("splits compact glyph strings and arrays via splitShortcutTokens", () => {
    expect(splitShortcutTokens("⌘⇧P", { platform: "mac" })).toEqual([
      ["⌘", "⇧", "P"],
    ]);
    expect(splitShortcutTokens("mod+enter", { platform: "mac" })).toEqual([
      ["⌘", "↵"],
    ]);
    expect(splitShortcutTokens(["mod", "k"], { platform: "windows" })).toEqual([
      ["Ctrl", "K"],
    ]);
    // Literal space and "space" both render a Space keycap
    expect(splitShortcutTokens(" ", { platform: "mac" })).toEqual([["Space"]]);
    expect(splitShortcutTokens("space", { platform: "windows" })).toEqual([
      ["Space"],
    ]);
    // Comma-separated aliases select the primary combo cleanly
    expect(splitShortcutTokens("mod+k, ctrl+p", { platform: "mac" })).toEqual([
      ["⌘", "K"],
    ]);
    expect(splitShortcutTokens(",", { platform: "mac" })).toEqual([[","]]);
    expect(splitShortcutTokens("mod+,", { platform: "mac" })).toEqual([
      ["⌘", ","],
    ]);
  });

  it("formats Enter consistently across all formatting APIs per platform", () => {
    for (const platform of ["mac", "windows", "linux"] as const) {
      const expected = platform === "mac" ? "↵" : "Enter";
      expect(formatKeyToken("enter", { platform })).toBe(expected);
      expect(formatHotkeySteps("enter", { platform })).toEqual([[expected]]);
      expect(getDisplayKeys("enter", { platform })).toEqual([expected]);
      expect(formatHotkeyDisplay("enter", { platform })).toBe(expected);
      expect(splitShortcutTokens("enter", { platform })).toEqual([[expected]]);
    }
  });
});

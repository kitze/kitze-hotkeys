import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  defineHotkeys,
  HotkeyProvider,
  Kbd,
  KbdShortcuts,
  MenuShortcut,
  menuShortcutKeys,
  ShortcutsCheatsheet,
  useHotkey,
} from "../../index";

const demoHotkeys = defineHotkeys({
  togglePalette: {
    keys: ["mod+k", "ctrl+p"],
    label: "Command Palette",
    description: "Open quick command search",
    category: "Global",
    keywords: ["search", "menu"],
  },
  toggleTheme: {
    keys: "alt+x",
    label: "Toggle Theme",
    description: "Switch light and dark appearance",
    category: "Appearance",
  },
  goHome: {
    keys: "g then h",
    label: "Go Home",
    category: "Navigation",
  },
  hiddenItem: {
    keys: "mod+.",
    label: "Internal Diagnostics",
    category: "Global",
    showInCheatsheet: false,
  },
});

describe("<Kbd />", () => {
  it("renders OS-aware formatted tokens and respects provider and prop overrides", () => {
    render(
      <HotkeyProvider platform="mac">
        <Kbd data-testid="mac-mod">mod</Kbd>
        <Kbd data-testid="mac-alt" keyName="alt" />
        <Kbd data-testid="win-override" platform="windows">
          mod
        </Kbd>
        <Kbd data-testid="text-style" displayStyle="text">
          mod
        </Kbd>
        <Kbd data-testid="raw" format={false}>
          mod
        </Kbd>
        <Kbd
          data-testid="styled"
          size="lg"
          variant="outline"
          className="custom-kbd"
        >
          enter
        </Kbd>
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("mac-mod").textContent).toBe("⌘");
    expect(screen.getByTestId("mac-alt").textContent).toBe("⌥");
    expect(screen.getByTestId("win-override").textContent).toBe("Ctrl");
    expect(screen.getByTestId("text-style").textContent).toBe("Cmd");
    expect(screen.getByTestId("raw").textContent).toBe("mod");

    const styled = screen.getByTestId("styled");
    expect(styled.textContent).toBe("↵");
    expect(styled.getAttribute("data-size")).toBe("lg");
    expect(styled.getAttribute("data-variant")).toBe("outline");
    expect(styled.className).toContain("custom-kbd");
  });
});

describe("<KbdShortcuts /> & <MenuShortcut />", () => {
  it("renders OS-idiomatic separators on macOS vs Windows and honors custom separator", () => {
    const { container: macContainer } = render(
      <KbdShortcuts keys="mod+shift+p" platform="mac" />,
    );
    const macKbds = Array.from(macContainer.querySelectorAll("kbd")).map(
      (el) => el.textContent,
    );
    expect(macKbds).toEqual(["⇧", "⌘", "P"]);
    expect(
      macContainer.querySelectorAll('[data-slot="kbd-shortcuts-separator"]'),
    ).toHaveLength(0);

    const { container: winContainer } = render(
      <KbdShortcuts keys="mod+shift+p" platform="windows" />,
    );
    const winKbds = Array.from(winContainer.querySelectorAll("kbd")).map(
      (el) => el.textContent,
    );
    expect(winKbds).toEqual(["Ctrl", "Shift", "P"]);
    const winSeps = Array.from(
      winContainer.querySelectorAll('[data-slot="kbd-shortcuts-separator"]'),
    ).map((el) => el.textContent);
    expect(winSeps).toEqual(["+", "+"]);

    const { container: forcedSep } = render(
      <KbdShortcuts keys="mod+k" platform="mac" separator="+" />,
    );
    expect(
      forcedSep.querySelector('[data-slot="kbd-shortcuts-separator"]')
        ?.textContent,
    ).toBe("+");
  });

  it("renders multi-step sequences and accepts shortcuts alias prop", () => {
    const { container } = render(
      <KbdShortcuts
        shortcuts="g then h"
        platform="mac"
        sequenceSeparator="→"
      />,
    );
    const kbds = Array.from(container.querySelectorAll("kbd")).map(
      (el) => el.textContent,
    );
    expect(kbds).toEqual(["G", "H"]);
    expect(
      container.querySelector('[data-slot="kbd-shortcuts-sequence-separator"]')
        ?.textContent,
    ).toBe("→");
  });

  it("renders <MenuShortcut /> for combo strings, glyph strings, and arrays", () => {
    expect(menuShortcutKeys("⌘⇧P", { platform: "mac" })).toEqual([
      "⌘",
      "⇧",
      "P",
    ]);

    const { container } = render(
      <div>
        <MenuShortcut shortcut="mod+k" platform="mac" data-testid="ms-combo" />
        <MenuShortcut
          shortcut="⌘⌫"
          platform="mac"
          destructive
          data-testid="ms-glyph"
        />
      </div>,
    );

    const comboKbds = Array.from(
      screen.getByTestId("ms-combo").querySelectorAll("kbd"),
    ).map((el) => el.textContent);
    expect(comboKbds).toEqual(["⌘", "K"]);

    const glyphEl = screen.getByTestId("ms-glyph");
    expect(glyphEl.getAttribute("data-destructive")).toBe("true");
    expect(
      Array.from(glyphEl.querySelectorAll("kbd")).map((el) => el.textContent),
    ).toEqual(["⌘", "⌫"]);
    expect(
      container.querySelectorAll('[data-slot="kbd-shortcuts-separator"]'),
    ).toHaveLength(0);
  });
});

describe("<ShortcutsCheatsheet />", () => {
  it("renders grouped hotkeys from a schema with category ordering, labels, and search", () => {
    const onQueryChange = vi.fn();

    render(
      <ShortcutsCheatsheet
        hotkeys={demoHotkeys}
        platform="mac"
        searchable
        onSearchQueryChange={onQueryChange}
        categoryOrder={["Navigation", "Global", "Appearance"]}
        categoryLabels={{ Global: "Global Actions" }}
        showAllCombos
      />,
    );

    // Hidden shortcut is excluded by default
    expect(screen.queryByText("Internal Diagnostics")).toBeNull();

    // Category order and custom label
    const headings = Array.from(
      document.querySelectorAll('[data-slot="shortcuts-cheatsheet-group-title"]'),
    ).map((el) => el.textContent);
    expect(headings).toEqual(["Navigation", "Global Actions", "Appearance"]);

    // Command Palette shows both aliases because showAllCombos is true
    const paletteRow = document.querySelector(
      '[data-hotkey-id="togglePalette"]',
    ) as HTMLElement;
    expect(paletteRow).not.toBeNull();
    expect(
      Array.from(paletteRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual(["⌘", "K", "⌃", "P"]);
    expect(within(paletteRow).getByText("Open quick command search")).toBeDefined();

    // Search filters by keyword and shows empty message when unmatched
    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "menu" } });
    expect(onQueryChange).toHaveBeenCalledWith("menu");
    expect(screen.getByText("Command Palette")).toBeDefined();
    expect(screen.queryByText("Toggle Theme")).toBeNull();

    fireEvent.change(searchInput, { target: { value: "does-not-exist" } });
    expect(screen.getByText("No shortcuts found.")).toBeDefined();
  });

  it("reads live registered hotkeys from <HotkeyProvider> and updates dynamically", () => {
    function DynamicFeature({ mounted }: { mounted: boolean }) {
      return mounted ? <FeatureShortcut /> : null;
    }

    function FeatureShortcut() {
      useHotkey("mod+e", () => {}, {
        id: "export",
        label: "Export Data",
        category: "Actions",
      });
      return null;
    }

    function StaticShortcut() {
      useHotkey("alt+x", () => {}, {
        id: "theme",
        label: "Toggle Theme",
        category: "Global",
      });
      return null;
    }

    const { rerender } = render(
      <HotkeyProvider platform="windows">
        <StaticShortcut />
        <DynamicFeature mounted />
        <ShortcutsCheatsheet />
      </HotkeyProvider>,
    );

    expect(screen.getByText("Toggle Theme")).toBeDefined();
    expect(screen.getByText("Export Data")).toBeDefined();

    const exportRow = document.querySelector(
      '[data-hotkey-id="export"]',
    ) as HTMLElement;
    expect(
      Array.from(exportRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual(["Ctrl", "E"]);

    // Unmounting feature removes it from the live cheatsheet
    rerender(
      <HotkeyProvider platform="windows">
        <StaticShortcut />
        <DynamicFeature mounted={false} />
        <ShortcutsCheatsheet />
      </HotkeyProvider>,
    );

    expect(screen.getByText("Toggle Theme")).toBeDefined();
    expect(screen.queryByText("Export Data")).toBeNull();
  });

  it("supports includeHidden, showDescriptions={false}, and custom renderItem", () => {
    render(
      <ShortcutsCheatsheet
        hotkeys={demoHotkeys}
        includeHidden
        showDescriptions={false}
        renderItem={(hotkey, defaultNode) => (
          <div data-testid={`wrapped-${hotkey.id}`}>{defaultNode}</div>
        )}
      />,
    );

    expect(screen.getByText("Internal Diagnostics")).toBeDefined();
    expect(screen.queryByText("Open quick command search")).toBeNull();
    expect(screen.getByTestId("wrapped-togglePalette")).toBeDefined();
  });
});

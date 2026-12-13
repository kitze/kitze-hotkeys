import * as React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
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
  usePlatform,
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

  it("renders literal Space bindings in KbdShortcuts, MenuShortcut, and ShortcutsCheatsheet", () => {
    const spaceSchema = defineHotkeys({
      playLiteral: { keys: " ", label: "Play (literal)", category: "Media" },
      playWord: { keys: "space", label: "Play (word)", category: "Media" },
    });

    const { container: kbdContainer } = render(
      <div>
        <KbdShortcuts keys=" " platform="mac" data-testid="kbd-space-literal" />
        <KbdShortcuts keys="space" platform="windows" data-testid="kbd-space-word" />
        <MenuShortcut shortcut=" " platform="mac" data-testid="menu-space-literal" />
        <ShortcutsCheatsheet hotkeys={spaceSchema} platform="mac" />
      </div>,
    );

    expect(
      Array.from(
        screen.getByTestId("kbd-space-literal").querySelectorAll("kbd"),
      ).map((k) => k.textContent),
    ).toEqual(["Space"]);
    expect(
      Array.from(
        screen.getByTestId("kbd-space-word").querySelectorAll("kbd"),
      ).map((k) => k.textContent),
    ).toEqual(["Space"]);
    expect(
      Array.from(
        screen.getByTestId("menu-space-literal").querySelectorAll("kbd"),
      ).map((k) => k.textContent),
    ).toEqual(["Space"]);

    const literalRow = kbdContainer.querySelector(
      '[data-hotkey-id="playLiteral"]',
    ) as HTMLElement;
    expect(
      Array.from(literalRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual(["Space"]);
  });

  it("renders comma-separated aliases, literal commas, and deduplicated categoryOrder cleanly", () => {
    const aliasSchema = defineHotkeys({
      search: {
        keys: "mod+k, ctrl+p",
        label: "Search",
        category: "Global",
      },
      settings: {
        keys: "mod+,, ctrl+.",
        label: "Settings",
        category: "Global",
      },
      commaOnly: {
        keys: ",",
        label: "Repeat Comma",
        category: "Navigation",
      },
    });

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const { rerender } = render(
      <ShortcutsCheatsheet
        hotkeys={aliasSchema}
        platform="mac"
        categoryOrder={["Global", "Global", "Navigation"]}
        showAllCombos={false}
      />,
    );

    // No duplicate category groups or duplicate-key warnings
    const headings = Array.from(
      document.querySelectorAll('[data-slot="shortcuts-cheatsheet-group-title"]'),
    ).map((el) => el.textContent);
    expect(headings).toEqual(["Global", "Navigation"]);
    expect(consoleError).not.toHaveBeenCalled();

    const searchRow = document.querySelector(
      '[data-hotkey-id="search"]',
    ) as HTMLElement;
    expect(
      Array.from(searchRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual(["⌘", "K"]);

    const settingsRow = document.querySelector(
      '[data-hotkey-id="settings"]',
    ) as HTMLElement;
    expect(
      Array.from(settingsRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual(["⌘", ","]);

    const commaRow = document.querySelector(
      '[data-hotkey-id="commaOnly"]',
    ) as HTMLElement;
    expect(
      Array.from(commaRow.querySelectorAll("kbd")).map((k) => k.textContent),
    ).toEqual([","]);

    // With showAllCombos={true}, both comma-separated aliases render separately
    rerender(
      <ShortcutsCheatsheet
        hotkeys={aliasSchema}
        platform="mac"
        showAllCombos
      />,
    );
    expect(
      Array.from(
        (
          document.querySelector('[data-hotkey-id="search"]') as HTMLElement
        ).querySelectorAll("kbd"),
      ).map((k) => k.textContent),
    ).toEqual(["⌘", "K", "⌃", "P"]);
    expect(
      Array.from(
        (
          document.querySelector('[data-hotkey-id="settings"]') as HTMLElement
        ).querySelectorAll("kbd"),
      ).map((k) => k.textContent),
    ).toEqual(["⌘", ",", "⌃", "."]);

    consoleError.mockRestore();
  });
});

describe("SSR hydration platform detection", () => {
  it("hydrates without mismatch when server (linux) and client (mac) platforms differ, while preserving explicit overrides", () => {
    const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(
      window.navigator,
      "platform",
    );
    const originalUserAgentDescriptor = Object.getOwnPropertyDescriptor(
      window.navigator,
      "userAgent",
    );

    function PlatformProbe() {
      const detected = usePlatform();
      return (
        <div>
          <span data-testid="detected">{detected}</span>
          <Kbd data-testid="auto-kbd">mod</Kbd>
          <Kbd data-testid="explicit-kbd" platform="windows">
            mod
          </Kbd>
        </div>
      );
    }

    const app = (
      <HotkeyProvider>
        <PlatformProbe />
      </HotkeyProvider>
    );

    const standalone = <PlatformProbe />;

    try {
      // Simulate server rendering (Linux / no Mac navigator)
      Object.defineProperty(window.navigator, "platform", {
        value: "Linux x86_64",
        configurable: true,
      });
      Object.defineProperty(window.navigator, "userAgent", {
        value: "Mozilla/5.0 (X11; Linux x86_64)",
        configurable: true,
      });

      const providerHtml = renderToString(app);
      const standaloneHtml = renderToString(standalone);

      expect(providerHtml).toContain('data-platform="linux"');
      expect(providerHtml).toContain("Ctrl");
      expect(standaloneHtml).toContain('data-platform="linux"');

      // Switch client navigator to macOS before hydration
      Object.defineProperty(window.navigator, "platform", {
        value: "MacIntel",
        configurable: true,
      });
      Object.defineProperty(window.navigator, "userAgent", {
        value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        configurable: true,
      });

      const onRecoverableError = vi.fn();
      const container1 = document.createElement("div");
      container1.innerHTML = providerHtml;
      document.body.appendChild(container1);

      let root1: ReturnType<typeof hydrateRoot>;
      act(() => {
        root1 = hydrateRoot(container1, app, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(
        container1.querySelector('[data-testid="detected"]')?.textContent,
      ).toBe("mac");
      expect(
        container1.querySelector('[data-testid="auto-kbd"]')?.textContent,
      ).toBe("⌘");
      expect(
        container1.querySelector('[data-testid="auto-kbd"]')?.getAttribute("data-platform"),
      ).toBe("mac");
      expect(
        container1.querySelector('[data-testid="explicit-kbd"]')?.textContent,
      ).toBe("Ctrl");

      act(() => {
        root1!.unmount();
      });
      container1.remove();

      // Also verify standalone usePlatform() hydration without <HotkeyProvider>
      const container2 = document.createElement("div");
      container2.innerHTML = standaloneHtml;
      document.body.appendChild(container2);

      let root2: ReturnType<typeof hydrateRoot>;
      act(() => {
        root2 = hydrateRoot(container2, standalone, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(
        container2.querySelector('[data-testid="detected"]')?.textContent,
      ).toBe("mac");
      expect(
        container2.querySelector('[data-testid="auto-kbd"]')?.textContent,
      ).toBe("⌘");

      act(() => {
        root2!.unmount();
      });
      container2.remove();
    } finally {
      if (originalPlatformDescriptor) {
        Object.defineProperty(
          window.navigator,
          "platform",
          originalPlatformDescriptor,
        );
      }
      if (originalUserAgentDescriptor) {
        Object.defineProperty(
          window.navigator,
          "userAgent",
          originalUserAgentDescriptor,
        );
      }
    }
  });
});

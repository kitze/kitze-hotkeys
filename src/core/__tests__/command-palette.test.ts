import { describe, expect, it, vi } from "vitest";

import { defineHotkeys, filterHotkeys, toCommandItems } from "../../core";

describe("toCommandItems", () => {
  const schema = defineHotkeys({
    toggleTheme: {
      keys: "alt+x",
      label: "Toggle Theme",
      description: "Switch light and dark theme",
      category: "Global",
      keywords: ["dark", "light"],
    },
    goHome: {
      keys: "g then h",
      label: "Go Home",
      category: "Navigation",
      scopes: ["global"],
    },
    editorFormat: {
      keys: "mod+shift+f",
      label: "Format Document",
      category: "Editor",
      scopes: ["editor"],
    },
    hiddenShortcut: {
      keys: "mod+.",
      label: "Hidden Action",
      showInCommandPalette: false,
    },
    disabledShortcut: {
      keys: "mod+backspace",
      label: "Disabled Action",
      disabled: true,
    },
  });

  it("converts schema into OS-aware command items and invokes handlers + onAfterSelect", () => {
    const toggleTheme = vi.fn();
    const onAfterSelect = vi.fn();

    const macItems = toCommandItems(
      schema,
      { toggleTheme },
      { platform: "mac", onAfterSelect },
    );

    expect(macItems.map((i) => i.id)).toEqual([
      "toggleTheme",
      "goHome",
      "editorFormat",
      "disabledShortcut",
    ]);

    const themeItem = macItems.find((i) => i.id === "toggleTheme")!;
    expect(themeItem.displayKeys).toEqual(["⌥", "X"]);
    expect(themeItem.displayShortcut).toBe("⌥X");
    expect(themeItem.keywords).toEqual(["dark", "light"]);
    expect(themeItem.disabled).toBe(false);

    themeItem.onSelect();
    expect(toggleTheme).toHaveBeenCalledTimes(1);
    expect(onAfterSelect).toHaveBeenCalledWith(themeItem);

    const disabledItem = macItems.find((i) => i.id === "disabledShortcut")!;
    expect(disabledItem.disabled).toBe(true);
    disabledItem.onSelect();
    expect(onAfterSelect).toHaveBeenCalledTimes(1);

    const winItems = toCommandItems(schema, {}, { platform: "windows" });
    const winFormat = winItems.find((i) => i.id === "editorFormat")!;
    expect(winFormat.displayKeys).toEqual(["Ctrl", "Shift", "F"]);
    expect(winFormat.displayShortcut).toBe("Ctrl+Shift+F");

    const goHome = winItems.find((i) => i.id === "goHome")!;
    expect(goHome.displaySteps).toEqual([["G"], ["H"]]);
    expect(goHome.displayKeys).toEqual(["G", "then", "H"]);
    expect(goHome.displayShortcut).toBe("G then H");
  });

  it("supports filtering by hidden, disabled, scopes, requireHandler, and disableUnbound", () => {
    const handler = vi.fn();

    const scoped = toCommandItems(
      schema,
      { editorFormat: handler },
      {
        platform: "mac",
        scopes: ["editor"],
        requireHandler: true,
      },
    );
    expect(scoped.map((i) => i.id)).toEqual(["editorFormat"]);

    const allWithHidden = toCommandItems(schema, undefined, {
      includeHidden: true,
      includeDisabled: false,
      disableUnbound: true,
    });
    // Because all have no handlers and disableUnbound marks them disabled, includeDisabled: false excludes all
    expect(allWithHidden).toEqual([]);

    const withUnboundDisabled = toCommandItems(
      schema,
      { toggleTheme: handler },
      { includeHidden: true, disableUnbound: true },
    );
    expect(withUnboundDisabled.find((i) => i.id === "toggleTheme")?.disabled).toBe(
      false,
    );
    expect(withUnboundDisabled.find((i) => i.id === "goHome")?.disabled).toBe(
      true,
    );
    expect(
      withUnboundDisabled.find((i) => i.id === "hiddenShortcut"),
    ).toBeDefined();
  });

  it("does not invoke onAfterSelect when selecting an unbound non-disabled command item", () => {
    const onAfterSelect = vi.fn();
    const items = toCommandItems(schema, {}, { disableUnbound: false, onAfterSelect });
    const unbound = items.find((i) => i.id === "toggleTheme")!;

    expect(unbound.disabled).toBe(false);
    unbound.onSelect();
    expect(onAfterSelect).not.toHaveBeenCalled();
  });

  it("normalizes comma-separated aliases and formats Enter consistently in toCommandItems", () => {
    const aliasSchema = defineHotkeys({
      search: {
        keys: "mod+k, ctrl+p",
        label: "Search",
      },
      submit: {
        keys: "mod+enter",
        label: "Submit",
      },
    });

    const macItems = toCommandItems(aliasSchema, {}, { platform: "mac" });
    const searchMac = macItems.find((i) => i.id === "search")!;
    expect(searchMac.shortcut).toBe("mod+k");
    expect(searchMac.shortcuts).toEqual(["mod+k", "ctrl+p"]);
    expect(searchMac.displayKeys).toEqual(["⌘", "K"]);
    expect(searchMac.displaySteps).toEqual([["⌘", "K"]]);
    expect(searchMac.displayShortcut).toBe("⌘K");

    const winItems = toCommandItems(aliasSchema, {}, { platform: "windows" });
    const submitWin = winItems.find((i) => i.id === "submit")!;
    expect(submitWin.displayKeys).toEqual(["Ctrl", "Enter"]);
    expect(submitWin.displaySteps).toEqual([["Ctrl", "Enter"]]);
    expect(submitWin.displayShortcut).toBe("Ctrl+Enter");
  });
});

describe("filterHotkeys", () => {
  const schema = defineHotkeys({
    toggleTheme: {
      keys: "alt+x",
      label: "Toggle Theme",
      description: "Switch light and dark mode",
      category: "Appearance",
      keywords: ["night"],
    },
    palette: {
      keys: "mod+k",
      label: "Command Palette",
      category: "Global",
    },
  });

  it("matches by label, description, category, keyword, raw combo, and formatted shortcut", () => {
    expect(filterHotkeys(schema, "night").map((h) => h.id)).toEqual([
      "toggleTheme",
    ]);
    expect(filterHotkeys(schema, "appearance").map((h) => h.id)).toEqual([
      "toggleTheme",
    ]);
    expect(
      filterHotkeys(schema, "⌘k", { platform: "mac" }).map((h) => h.id),
    ).toEqual(["palette"]);
    expect(
      filterHotkeys(schema, "ctrl+k", { platform: "windows" }).map((h) => h.id),
    ).toEqual(["palette"]);
    expect(filterHotkeys(schema, "   ")).toHaveLength(2);
  });
});

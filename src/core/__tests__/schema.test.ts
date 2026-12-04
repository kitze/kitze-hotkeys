import { describe, expect, expectTypeOf, it } from "vitest";

import {
  defineHotkeys,
  groupHotkeysByCategory,
  isHotkeySchema,
  mergeHotkeys,
  resolveHotkeyList,
  type HotkeyCategoryOf,
  type HotkeyHandlers,
  type HotkeyIdOf,
  type RequiredHotkeyHandlers,
} from "../../core";

describe("defineHotkeys", () => {
  it("preserves literal IDs, categories, keys, and metadata from a record", () => {
    const schema = defineHotkeys({
      toggleTheme: {
        keys: "alt+x",
        label: "Toggle Theme",
        description: "Switch between light and dark mode",
        category: "Global",
        keywords: ["dark", "light", "appearance"],
      },
      toggleCommandPalette: {
        keys: ["mod+k", "ctrl+p"],
        label: "Toggle Command Palette",
        category: "Navigation",
        enableOnFormTags: true,
        showInCheatsheet: true,
        showInCommandPalette: true,
      },
      secretDebug: {
        keys: "mod+shift+d",
        label: "Debug Overlay",
        showInCheatsheet: false,
        showInCommandPalette: false,
        scopes: ["dev"],
      },
    });

    expect(isHotkeySchema(schema)).toBe(true);
    expect(isHotkeySchema({})).toBe(false);
    expect(schema.ids).toEqual([
      "toggleTheme",
      "toggleCommandPalette",
      "secretDebug",
    ]);
    expect(schema.categories).toEqual(["Global", "Navigation", "General"]);
    expect(schema.list).toHaveLength(3);

    const palette = schema.get("toggleCommandPalette");
    expect(palette.id).toBe("toggleCommandPalette");
    expect(palette.keys).toEqual(["mod+k", "ctrl+p"]);
    expect(palette.primaryKey).toBe("mod+k");
    expect(palette.enableOnFormTags).toBe(true);

    const secret = schema.byId.secretDebug;
    expect(secret.category).toBe("General");
    expect(secret.showInCheatsheet).toBe(false);
    expect(secret.showInCommandPalette).toBe(false);
    expect(secret.scopes).toEqual(["dev"]);

    expect(schema.has("toggleTheme")).toBe(true);
    expect(schema.has("unknown")).toBe(false);
    expect(() => schema.get("unknown" as never)).toThrow(
      'Unknown hotkey id: "unknown"',
    );

    expect(schema.pick("toggleTheme").map((h) => h.id)).toEqual([
      "toggleTheme",
    ]);
    expect(schema.omit("secretDebug").map((h) => h.id)).toEqual([
      "toggleTheme",
      "toggleCommandPalette",
    ]);

    expect(Object.isFrozen(schema)).toBe(true);
    expect(Object.isFrozen(schema.list)).toBe(true);
    expect(Object.isFrozen(palette)).toBe(true);

    // Compile-time type assertions
    type Ids = HotkeyIdOf<typeof schema>;
    type Cats = HotkeyCategoryOf<typeof schema>;
    expectTypeOf<Ids>().toEqualTypeOf<
      "toggleTheme" | "toggleCommandPalette" | "secretDebug"
    >();
    expectTypeOf<Cats>().toEqualTypeOf<"Global" | "Navigation" | "General">();

    const partialHandlers: HotkeyHandlers<typeof schema> = {
      toggleTheme: () => {},
    };
    const fullHandlers: RequiredHotkeyHandlers<typeof schema> = {
      toggleTheme: () => {},
      toggleCommandPalette: () => {},
      secretDebug: () => {},
    };
    expect(Object.keys(partialHandlers)).toHaveLength(1);
    expect(Object.keys(fullHandlers)).toHaveLength(3);
  });

  it("supports array definition input while preserving literal IDs", () => {
    const schema = defineHotkeys([
      {
        id: "openChat",
        keys: "alt+c",
        label: "Open AI Chat",
        category: "App",
      },
      {
        id: "goHome",
        keys: "g then h",
        label: "Go Home",
        category: "Navigation",
      },
    ]);

    expect(schema.ids).toEqual(["openChat", "goHome"]);
    expect(schema.get("goHome").primaryKey).toBe("g then h");

    type Ids = HotkeyIdOf<typeof schema>;
    expectTypeOf<Ids>().toEqualTypeOf<"openChat" | "goHome">();
  });

  it("merges multiple schemas and lets later schemas override earlier IDs", () => {
    const base = defineHotkeys({
      toggleTheme: { keys: "alt+x", label: "Toggle Theme", category: "Global" },
      search: { keys: "mod+k", label: "Search", category: "Global" },
    });
    const extra = defineHotkeys({
      search: { keys: "mod+p", label: "Quick Search", category: "Global" },
      openChat: { keys: "alt+c", label: "Open Chat", category: "App" },
    });

    const merged = mergeHotkeys(base, extra);
    expect(merged.ids).toEqual(["toggleTheme", "search", "openChat"]);
    expect(merged.get("search").primaryKey).toBe("mod+p");
    expect(merged.get("search").label).toBe("Quick Search");
    expect(merged.get("openChat").category).toBe("App");

    type MergedIds = HotkeyIdOf<typeof merged>;
    expectTypeOf<MergedIds>().toEqualTypeOf<
      "toggleTheme" | "search" | "openChat"
    >();
  });
});

describe("groupHotkeysByCategory", () => {
  const schema = defineHotkeys({
    a: { keys: "mod+a", label: "Alpha", category: "Editor" },
    b: { keys: "mod+b", label: "Beta", category: "Global" },
    c: { keys: "mod+c", label: "Gamma", category: "Editor" },
    d: { keys: "mod+d", label: "Delta" },
  });

  it("groups items in first-seen category order by default", () => {
    const groups = groupHotkeysByCategory(schema);
    expect(groups.map((g) => g.category)).toEqual([
      "Editor",
      "Global",
      "General",
    ]);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(["a", "c"]);
    expect(groups[1]?.items.map((i) => i.id)).toEqual(["b"]);
    expect(groups[2]?.items.map((i) => i.id)).toEqual(["d"]);
  });

  it("respects categoryOrder, filter, and custom defaultCategory", () => {
    const list = resolveHotkeyList(schema).map((item) =>
      item.id === "d" ? { ...item, category: "" } : item,
    );
    const groups = groupHotkeysByCategory(list, {
      categoryOrder: ["Global", "Editor"],
      defaultCategory: "Other",
      filter: (item) => item.id !== "c",
    });

    expect(groups.map((g) => g.category)).toEqual([
      "Global",
      "Editor",
      "Other",
    ]);
    expect(groups[1]?.items.map((i) => i.id)).toEqual(["a"]);
  });
});

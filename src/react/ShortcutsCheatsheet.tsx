import * as React from "react";

import { filterHotkeys } from "../core/command-palette";
import { normalizeComboAliases } from "../core/parser";
import { groupHotkeysByCategory, resolveHotkeyList } from "../core/schema";
import type {
  HotkeyDefinition,
  HotkeyDisplayStyle,
  HotkeySchemaLike,
  Platform,
} from "../core/types";
import { useOptionalHotkeyRegistry, usePlatform } from "./context";
import type { KbdSize, KbdVariant } from "./Kbd";
import { KbdShortcuts, type KbdShortcutsClassNames } from "./KbdShortcuts";
import { cx } from "./utils";

export interface ShortcutsCheatsheetClassNames extends KbdShortcutsClassNames {
  searchWrapper?: string;
  searchInput?: string;
  groups?: string;
  group?: string;
  groupTitle?: string;
  list?: string;
  item?: string;
  itemContent?: string;
  label?: string;
  description?: string;
  shortcuts?: string;
  aliasSeparator?: string;
  empty?: string;
}

export interface ShortcutsCheatsheetProps
  extends Omit<React.ComponentPropsWithoutRef<"section">, "children"> {
  /**
   * Explicit `HotkeySchema` or array of `HotkeyDefinition`s to display.
   * When omitted, automatically reads live registered hotkeys from `<HotkeyProvider>`.
   */
  hotkeys?: HotkeySchemaLike | readonly HotkeyDefinition[];
  /** Explicit OS platform override. */
  platform?: Platform;
  /** Symbol vs text keycap display style override. */
  displayStyle?: HotkeyDisplayStyle;
  /** Render a built-in search input to filter shortcuts. @default false */
  searchable?: boolean;
  /** Controlled search query value (works with or without `searchable`). */
  searchQuery?: string;
  /** Callback invoked when the built-in search input changes. */
  onSearchQueryChange?: (query: string) => void;
  /** Placeholder text for the search input. @default "Search shortcuts..." */
  searchPlaceholder?: string;
  /** Preferred ordering of category groups. */
  categoryOrder?: readonly string[];
  /** Custom display heading overrides per category key. */
  categoryLabels?: Readonly<Record<string, string>>;
  /** Fallback category heading when an item has no category. @default "General" */
  defaultCategory?: string;
  /** Include hotkeys marked `showInCheatsheet: false`. @default false */
  includeHidden?: boolean;
  /** Show hotkey descriptions beneath labels when present. @default true */
  showDescriptions?: boolean;
  /** Render every alias combo if a hotkey defines multiple `keys`. @default false */
  showAllCombos?: boolean;
  /** Separator between keys inside `<KbdShortcuts />`. */
  separator?: React.ReactNode | null;
  /** Separator between steps of a sequence shortcut. @default "then" */
  sequenceSeparator?: React.ReactNode;
  /** Message rendered when no shortcuts match. @default "No shortcuts found." */
  emptyMessage?: React.ReactNode;
  /** Keycap size preset. @default "md" */
  size?: KbdSize;
  /** Keycap visual variant. @default "default" */
  variant?: KbdVariant;
  /** Fine-grained slot class overrides. */
  classNames?: ShortcutsCheatsheetClassNames;
  /** Optional custom item renderer receiving the hotkey and default rendered node. */
  renderItem?: (
    hotkey: HotkeyDefinition,
    defaultNode: React.ReactNode,
  ) => React.ReactNode;
}

/**
 * Grouped keyboard shortcuts cheatsheet component.
 *
 * Displays either explicitly passed hotkeys (`HotkeySchema` or `HotkeyDefinition[]`)
 * or live registered hotkeys from `<HotkeyProvider>`, grouped by category with
 * optional search filtering and OS-aware `<KbdShortcuts />` rendering.
 */
export function ShortcutsCheatsheet({
  hotkeys: hotkeysProp,
  platform,
  displayStyle,
  searchable = false,
  searchQuery: controlledQuery,
  onSearchQueryChange,
  searchPlaceholder = "Search shortcuts...",
  categoryOrder,
  categoryLabels,
  defaultCategory = "General",
  includeHidden = false,
  showDescriptions = true,
  showAllCombos = false,
  separator,
  sequenceSeparator = "then",
  emptyMessage = "No shortcuts found.",
  size = "md",
  variant = "default",
  className,
  classNames,
  renderItem,
  ...rest
}: ShortcutsCheatsheetProps): React.ReactElement {
  const registry = useOptionalHotkeyRegistry();
  const resolvedPlatform = usePlatform(platform);
  const [uncontrolledQuery, setUncontrolledQuery] = React.useState("");

  const query = controlledQuery ?? uncontrolledQuery;
  const handleQueryChange = (next: string) => {
    if (controlledQuery === undefined) {
      setUncontrolledQuery(next);
    }
    onSearchQueryChange?.(next);
  };

  const sourceList: readonly HotkeyDefinition[] = React.useMemo(() => {
    if (hotkeysProp !== undefined) {
      return resolveHotkeyList(hotkeysProp);
    }
    return registry?.hotkeys ?? [];
  }, [hotkeysProp, registry?.hotkeys]);

  const visibleList = React.useMemo(() => {
    const base = includeHidden
      ? sourceList
      : sourceList.filter((item) => item.showInCheatsheet !== false);

    return query.trim()
      ? filterHotkeys(base, query, { platform: resolvedPlatform })
      : base;
  }, [sourceList, includeHidden, query, resolvedPlatform]);

  const groups = React.useMemo(
    () =>
      groupHotkeysByCategory(visibleList, {
        categoryOrder,
        defaultCategory,
      }),
    [visibleList, categoryOrder, defaultCategory],
  );

  return (
    <section
      aria-label="Keyboard shortcuts"
      data-slot="shortcuts-cheatsheet"
      data-platform={resolvedPlatform}
      className={cx("space-y-4", className, classNames?.root)}
      {...rest}
    >
      {searchable && (
        <div
          data-slot="shortcuts-cheatsheet-search"
          className={cx("w-full", classNames?.searchWrapper)}
        >
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            data-slot="shortcuts-cheatsheet-search-input"
            className={cx(
              "w-full rounded-md border border-neutral-300 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:focus:border-neutral-400",
              classNames?.searchInput,
            )}
          />
        </div>
      )}

      {groups.length === 0 ? (
        <div
          data-slot="shortcuts-cheatsheet-empty"
          className={cx(
            "py-6 text-center text-sm opacity-65",
            classNames?.empty,
          )}
        >
          {emptyMessage}
        </div>
      ) : (
        <div
          data-slot="shortcuts-cheatsheet-groups"
          className={cx("space-y-5", classNames?.groups)}
        >
          {groups.map((group) => {
            const heading = categoryLabels?.[group.category] ?? group.category;
            return (
              <div
                key={group.category}
                data-slot="shortcuts-cheatsheet-group"
                data-category={group.category}
                className={cx("space-y-2", classNames?.group)}
              >
                <h3
                  data-slot="shortcuts-cheatsheet-group-title"
                  className={cx(
                    "text-xs font-semibold tracking-wider uppercase opacity-65",
                    classNames?.groupTitle,
                  )}
                >
                  {heading}
                </h3>
                <ul
                  data-slot="shortcuts-cheatsheet-list"
                  className={cx("m-0 list-none space-y-1 p-0", classNames?.list)}
                >
                  {group.items.map((item) => {
                    const normalizedAliases = normalizeComboAliases(item.keys);
                    const primaryAlias = item.primaryKey
                      ? normalizeComboAliases(item.primaryKey)[0]
                      : undefined;
                    const combosToRender = showAllCombos
                      ? normalizedAliases
                      : primaryAlias
                        ? [primaryAlias]
                        : normalizedAliases.slice(0, 1);

                    const defaultNode = (
                      <li
                        key={item.id}
                        data-slot="shortcuts-cheatsheet-item"
                        data-hotkey-id={item.id}
                        className={cx(
                          "flex items-center justify-between gap-4 rounded-md px-2.5 py-1.5 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800/50",
                          classNames?.item,
                        )}
                      >
                        <div
                          data-slot="shortcuts-cheatsheet-item-content"
                          className={cx("min-w-0 flex-1", classNames?.itemContent)}
                        >
                          <div
                            data-slot="shortcuts-cheatsheet-label"
                            className={cx("text-sm font-medium", classNames?.label)}
                          >
                            {item.label}
                          </div>
                          {showDescriptions && item.description && (
                            <div
                              data-slot="shortcuts-cheatsheet-description"
                              className={cx(
                                "text-xs opacity-65",
                                classNames?.description,
                              )}
                            >
                              {item.description}
                            </div>
                          )}
                        </div>
                        <div
                          data-slot="shortcuts-cheatsheet-shortcuts"
                          className={cx(
                            "flex shrink-0 items-center gap-1.5",
                            classNames?.shortcuts,
                          )}
                        >
                          {combosToRender.map((combo, idx) => (
                            <React.Fragment key={`${item.id}-${combo}-${idx}`}>
                              <KbdShortcuts
                                keys={combo}
                                platform={resolvedPlatform}
                                displayStyle={displayStyle}
                                separator={separator}
                                sequenceSeparator={sequenceSeparator}
                                size={size}
                                variant={variant}
                                classNames={{
                                  step: classNames?.step,
                                  key: classNames?.key,
                                  separator: classNames?.separator,
                                  sequenceSeparator:
                                    classNames?.sequenceSeparator,
                                }}
                              />
                              {idx < combosToRender.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  data-slot="shortcuts-cheatsheet-alias-separator"
                                  className={cx(
                                    "text-xs opacity-50 select-none",
                                    classNames?.aliasSeparator,
                                  )}
                                >
                                  /
                                </span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </li>
                    );

                    return renderItem ? (
                      <React.Fragment key={item.id}>
                        {renderItem(item, defaultNode)}
                      </React.Fragment>
                    ) : (
                      defaultNode
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

import {
  formatHotkeyDisplay,
  formatHotkeySteps,
  getDisplayKeys,
} from "./format";
import { isScopeActive } from "./matcher";
import { normalizeComboAliases } from "./parser";
import { detectPlatform } from "./platform";
import { isHotkeySchema } from "./schema";
import type {
  CommandItem,
  HotkeyDefinition,
  HotkeyHandler,
  HotkeyIdOf,
  HotkeySchemaLike,
  Platform,
  RegisteredHotkeyLike,
  ToCommandItemsOptions,
} from "./types";

/**
 * Filters hotkeys by a free-text search query matching label, description,
 * category, keywords, raw shortcut strings, and formatted shortcut display text.
 */
export function filterHotkeys<
  T extends Pick<
    HotkeyDefinition,
    "label" | "description" | "category" | "keywords" | "keys" | "primaryKey"
  > = HotkeyDefinition,
>(
  hotkeys: HotkeySchemaLike | readonly T[],
  query: string,
  options?: { platform?: Platform },
): T[] {
  const list: readonly T[] = isHotkeySchema(hotkeys)
    ? (hotkeys.list as unknown as readonly T[])
    : hotkeys;

  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...list];
  }

  const platform = options?.platform ?? detectPlatform();

  return list.filter((item) => {
    const formatted = formatHotkeyDisplay(item.keys, { platform, all: true });
    const haystack = [
      item.label,
      item.description ?? "",
      item.category ?? "",
      ...(item.keywords ?? []),
      ...item.keys,
      formatted,
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalized);
  });
}

/**
 * Headless command-palette adapter converting a `HotkeySchema`, array of `HotkeyDefinition`s,
 * or live registered hotkeys into structured `CommandItem` objects ready for `cmdk`,
 * Base UI, Radix, or any custom command palette.
 */
export function toCommandItems<TSchema extends HotkeySchemaLike>(
  hotkeys: TSchema,
  handlers?: Partial<Record<HotkeyIdOf<TSchema>, HotkeyHandler>>,
  options?: ToCommandItemsOptions<HotkeyIdOf<TSchema>>,
): CommandItem<HotkeyIdOf<TSchema>>[];
export function toCommandItems<TId extends string = string>(
  hotkeys: readonly RegisteredHotkeyLike<TId>[],
  handlers?: Partial<Record<TId, HotkeyHandler>>,
  options?: ToCommandItemsOptions<TId>,
): CommandItem<TId>[];
export function toCommandItems(
  hotkeys: HotkeySchemaLike | readonly RegisteredHotkeyLike[],
  handlers?: Partial<Record<string, HotkeyHandler>>,
  options?: ToCommandItemsOptions,
): CommandItem[] {
  const entries: readonly RegisteredHotkeyLike[] = isHotkeySchema(hotkeys)
    ? (hotkeys.list as readonly RegisteredHotkeyLike[])
    : hotkeys;

  const platform = options?.platform ?? detectPlatform();
  const style = options?.style;
  const includeHidden = options?.includeHidden ?? false;
  const includeDisabled = options?.includeDisabled ?? true;
  const requireHandler = options?.requireHandler ?? false;
  const disableUnbound = options?.disableUnbound ?? false;
  const defaultCategory = options?.defaultCategory ?? "General";

  const items: CommandItem[] = [];

  for (const entry of entries) {
    if (!includeHidden && entry.showInCommandPalette === false) {
      continue;
    }

    if (options?.scopes && !isScopeActive(entry.scopes, options.scopes)) {
      continue;
    }

    const explicitHandler = handlers?.[entry.id];
    const resolvedHandler = explicitHandler ?? entry.handler;

    if (requireHandler && !resolvedHandler) {
      continue;
    }

    const disabled = Boolean(
      entry.disabled ||
        entry.enabled === false ||
        (disableUnbound && !resolvedHandler),
    );

    if (!includeDisabled && disabled) {
      continue;
    }

    const shortcuts = normalizeComboAliases(entry.keys);
    const primaryCandidates = entry.primaryKey
      ? normalizeComboAliases(entry.primaryKey)
      : [];
    const shortcut = primaryCandidates[0] ?? shortcuts[0] ?? "";
    const displaySteps = shortcut
      ? formatHotkeySteps(shortcut, { platform, style })
      : [];
    const displayKeys = shortcut
      ? getDisplayKeys(shortcut, {
          platform,
          style,
          sequenceSeparator: options?.sequenceSeparator,
        })
      : [];
    const displayShortcut = shortcut
      ? formatHotkeyDisplay(shortcut, {
          platform,
          style,
          separator: options?.separator,
          sequenceSeparator: options?.sequenceSeparator,
        })
      : "";

    const item: CommandItem = {
      id: entry.id,
      label: entry.label,
      description: entry.description,
      category: entry.category?.trim() || defaultCategory,
      keywords: entry.keywords ?? [],
      shortcut,
      shortcuts,
      displayKeys,
      displaySteps,
      displayShortcut,
      disabled,
      scopes: entry.scopes,
      meta: entry.meta,
      onSelect: () => {
        if (disabled || !resolvedHandler) {
          return;
        }
        const syntheticEvent =
          typeof KeyboardEvent !== "undefined"
            ? new KeyboardEvent("keydown")
            : ({} as KeyboardEvent);
        resolvedHandler(syntheticEvent);
        options?.onAfterSelect?.(item);
      },
    };

    items.push(item);
  }

  return items;
}

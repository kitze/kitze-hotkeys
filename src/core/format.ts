import { normalizeKeyToken, parseHotkeyCombo, parseHotkeyCombos } from "./parser";
import { detectPlatform } from "./platform";
import type {
  HotkeyComboInput,
  HotkeyDisplayStyle,
  ParsedKeyStep,
  Platform,
} from "./types";

export interface FormatKeyOptions {
  platform?: Platform;
  style?: HotkeyDisplayStyle;
}

export interface FormatHotkeyOptions extends FormatKeyOptions {
  /**
   * Separator between keys within a single step.
   * Defaults to `""` on macOS in symbol mode (e.g. `"⌘K"`), and `"+"` otherwise (e.g. `"Ctrl+K"`).
   */
  separator?: string;
  /**
   * Separator between steps of a chord/sequence (e.g. `"G then H"`).
   * @default " then "
   */
  sequenceSeparator?: string;
  /**
   * Separator between multiple alias combos when `all: true`.
   * @default " / "
   */
  comboSeparator?: string;
  /**
   * When multiple combos are passed, format all of them joined by `comboSeparator`
   * instead of only the primary combo.
   * @default false
   */
  all?: boolean;
}

const MAC_SYMBOLS: Readonly<Record<string, string>> = {
  mod: "⌘",
  meta: "⌘",
  cmd: "⌘",
  command: "⌘",
  super: "⌘",
  win: "⌘",
  ctrl: "⌃",
  control: "⌃",
  alt: "⌥",
  opt: "⌥",
  option: "⌥",
  shift: "⇧",
  enter: "↵",
  return: "↵",
  escape: "⎋",
  esc: "⎋",
  backspace: "⌫",
  delete: "⌦",
  del: "⌦",
  tab: "⇥",
  " ": "Space",
  space: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
};

const TEXT_LABELS_MAC: Readonly<Record<string, string>> = {
  mod: "Cmd",
  meta: "Cmd",
  cmd: "Cmd",
  command: "Cmd",
  super: "Cmd",
  win: "Cmd",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Option",
  opt: "Option",
  option: "Option",
  shift: "Shift",
  enter: "Enter",
  return: "Enter",
  escape: "Esc",
  esc: "Esc",
  backspace: "Backspace",
  delete: "Del",
  del: "Del",
  tab: "Tab",
  " ": "Space",
  space: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
};

const NON_MAC_LABELS: Readonly<Record<string, string>> = {
  mod: "Ctrl",
  ctrl: "Ctrl",
  control: "Ctrl",
  alt: "Alt",
  opt: "Alt",
  option: "Alt",
  shift: "Shift",
  enter: "↵",
  return: "↵",
  escape: "Esc",
  esc: "Esc",
  backspace: "Backspace",
  delete: "Del",
  del: "Del",
  tab: "Tab",
  " ": "Space",
  space: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "PgUp",
  pagedown: "PgDn",
  home: "Home",
  end: "End",
  capslock: "Caps",
  insert: "Ins",
};

const NON_MAC_TEXT_OVERRIDES: Readonly<Record<string, string>> = {
  enter: "Enter",
  return: "Enter",
};

const ALREADY_SYMBOL_REGEX = /^[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→␣]$/u;

/**
 * Formats a single key or modifier token for display on the given platform.
 *
 * Examples:
 * - `formatKeyToken("mod", { platform: "mac" })` → `"⌘"`
 * - `formatKeyToken("mod", { platform: "windows" })` → `"Ctrl"`
 * - `formatKeyToken("alt", { platform: "mac" })` → `"⌥"`
 * - `formatKeyToken("alt", { platform: "linux" })` → `"Alt"`
 * - `formatKeyToken("enter")` → `"↵"`
 */
export function formatKeyToken(
  token: string,
  options?: FormatKeyOptions,
): string {
  if (!token) {
    return "";
  }

  const trimmed = token === " " ? " " : token.trim();
  if (ALREADY_SYMBOL_REGEX.test(trimmed)) {
    return trimmed;
  }

  const platform = options?.platform ?? detectPlatform();
  const explicitStyle = options?.style;
  const style: HotkeyDisplayStyle =
    explicitStyle ?? (platform === "mac" ? "symbols" : "text");

  const lower = trimmed === " " ? " " : trimmed.toLowerCase();

  // Handle explicit modifier tokens first (preserve "mod" vs "meta" distinction)
  if (platform === "mac") {
    const table = style === "symbols" ? MAC_SYMBOLS : TEXT_LABELS_MAC;
    if (lower in table) {
      return table[lower]!;
    }
    const normalized = normalizeKeyToken(trimmed);
    if (normalized in table) {
      return table[normalized]!;
    }
  } else {
    if (
      lower === "meta" ||
      lower === "cmd" ||
      lower === "command" ||
      lower === "super" ||
      lower === "win" ||
      lower === "windows"
    ) {
      return platform === "windows" ? "Win" : "Super";
    }
    if (style === "text" && lower in NON_MAC_TEXT_OVERRIDES) {
      return NON_MAC_TEXT_OVERRIDES[lower]!;
    }
    if (lower in NON_MAC_LABELS) {
      return NON_MAC_LABELS[lower]!;
    }
    const normalized = normalizeKeyToken(trimmed);
    if (style === "text" && normalized in NON_MAC_TEXT_OVERRIDES) {
      return NON_MAC_TEXT_OVERRIDES[normalized]!;
    }
    if (normalized in NON_MAC_LABELS) {
      return NON_MAC_LABELS[normalized]!;
    }
  }

  const normalized = normalizeKeyToken(trimmed);

  // Function keys F1-F24
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(normalized)) {
    return normalized.toUpperCase();
  }

  // Single ASCII letters -> uppercase
  if (normalized.length === 1 && normalized >= "a" && normalized <= "z") {
    return normalized.toUpperCase();
  }

  return normalized;
}

/**
 * Formats a parsed single step into an ordered list of display key tokens.
 * Follows platform-standard modifier order:
 * - macOS: Ctrl, Option, Shift, Command, Key (`⌃⌥⇧⌘K`)
 * - Windows/Linux: Ctrl, Alt, Shift, Win/Super, Key (`Ctrl+Alt+Shift+K`)
 */
export function formatParsedStep(
  step: ParsedKeyStep,
  options?: FormatKeyOptions,
): string[] {
  const platform = options?.platform ?? detectPlatform();
  const tokens: string[] = [];

  if (platform === "mac") {
    if (step.ctrl) tokens.push(formatKeyToken("ctrl", options));
    if (step.alt) tokens.push(formatKeyToken("alt", options));
    if (step.shift) tokens.push(formatKeyToken("shift", options));
    if (step.mod || step.meta) tokens.push(formatKeyToken("mod", options));
  } else {
    if (step.mod || step.ctrl) tokens.push(formatKeyToken("ctrl", options));
    if (step.alt) tokens.push(formatKeyToken("alt", options));
    if (step.shift) tokens.push(formatKeyToken("shift", options));
    if (step.meta) tokens.push(formatKeyToken("meta", options));
  }

  if (step.key) {
    tokens.push(formatKeyToken(step.key, options));
  }

  return tokens;
}

/**
 * Formats a hotkey combo or sequence into an array of steps, each containing
 * OS-formatted key tokens.
 *
 * Examples:
 * - `"mod+shift+p"` on Mac → `[["⇧", "⌘", "P"]]`
 * - `"mod+k"` on Windows → `[["Ctrl", "K"]]`
 * - `"g then h"` → `[["G"], ["H"]]`
 */
export function formatHotkeySteps(
  combo: string,
  options?: FormatKeyOptions,
): string[][] {
  const parsed = parseHotkeyCombo(combo);
  return parsed.steps.map((step) => formatParsedStep(step, options));
}

/**
 * Returns a flat array of OS-formatted display tokens for a hotkey combo.
 * For sequences like `"g then h"`, inserts `"then"` (or `sequenceSeparator.trim()`)
 * between step tokens so it can be rendered flat if desired.
 */
export function getDisplayKeys(
  combo: HotkeyComboInput,
  options?: FormatHotkeyOptions,
): string[] {
  const combos = parseHotkeyCombos(combo);
  const first = combos[0];
  if (!first) {
    return [];
  }

  const steps = first.steps.map((step) => formatParsedStep(step, options));
  if (steps.length <= 1) {
    return steps[0] ?? [];
  }

  const seqSep = (options?.sequenceSeparator ?? " then ").trim();
  const flat: string[] = [];
  steps.forEach((stepTokens, index) => {
    flat.push(...stepTokens);
    if (seqSep && index < steps.length - 1) {
      flat.push(seqSep);
    }
  });
  return flat;
}

/**
 * Formats a hotkey combo (or array of aliases) into a human-readable OS-aware string.
 *
 * Examples:
 * - `formatHotkeyDisplay("mod+k", { platform: "mac" })` → `"⌘K"`
 * - `formatHotkeyDisplay("mod+k", { platform: "windows" })` → `"Ctrl+K"`
 * - `formatHotkeyDisplay("g then h", { platform: "mac" })` → `"G then H"`
 */
export function formatHotkeyDisplay(
  combo: HotkeyComboInput,
  options?: FormatHotkeyOptions,
): string {
  const platform = options?.platform ?? detectPlatform();
  const style: HotkeyDisplayStyle =
    options?.style ?? (platform === "mac" ? "symbols" : "text");
  const separator =
    options?.separator ?? (platform === "mac" && style === "symbols" ? "" : "+");
  const sequenceSeparator = options?.sequenceSeparator ?? " then ";
  const comboSeparator = options?.comboSeparator ?? " / ";

  const parsedList = parseHotkeyCombos(combo);
  if (parsedList.length === 0) {
    return "";
  }

  const targetList = options?.all ? parsedList : [parsedList[0]!];
  const formattedCombos = targetList.map((parsed) =>
    parsed.steps
      .map((step) =>
        formatParsedStep(step, { platform, style }).join(separator),
      )
      .join(sequenceSeparator),
  );

  return formattedCombos.join(comboSeparator);
}

/**
 * Splits a compact symbol string (like `"⌘⇧P"`) or combo string (like `"mod+k"`)
 * into individual OS-formatted tokens for `<MenuShortcut />` and `<KbdShortcuts />`.
 */
export function splitShortcutTokens(
  shortcut: string | readonly string[],
  options?: FormatKeyOptions,
): string[][] {
  if (Array.isArray(shortcut)) {
    const tokens = shortcut
      .map((token) => formatKeyToken(token, options))
      .filter(Boolean);
    return tokens.length > 0 ? [tokens] : [];
  }

  const value = shortcut as string;
  const raw = value === " " ? value : value.trim();
  if (!raw) {
    return [];
  }

  // If the string already contains Mac symbol glyphs without "+", split by glyph/segment
  if (!raw.includes("+") && /[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→]/u.test(raw)) {
    const parts = (
      raw.match(/[⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→]|[^⌘⌥⇧⌃↵⌫⌦⎋⇥↑↓←→\s]+/gu) ?? []
    )
      .map((part) => formatKeyToken(part, options))
      .filter(Boolean);
    return parts.length > 0 ? [parts] : [];
  }

  const parsedCombos = parseHotkeyCombos(raw);
  const first = parsedCombos[0];
  if (!first) {
    return [];
  }
  return first.steps.map((step) => formatParsedStep(step, options));
}

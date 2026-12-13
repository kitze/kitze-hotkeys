import type {
  HotkeyComboInput,
  ParsedHotkeyCombo,
  ParsedKeyStep,
} from "./types";

const KEY_ALIASES: Readonly<Record<string, string>> = {
  esc: "escape",
  escape: "escape",
  return: "enter",
  enter: "enter",
  del: "delete",
  delete: "delete",
  bs: "backspace",
  backspace: "backspace",
  space: " ",
  spacebar: " ",
  " ": " ",
  tab: "tab",
  up: "arrowup",
  arrowup: "arrowup",
  down: "arrowdown",
  arrowdown: "arrowdown",
  left: "arrowleft",
  arrowleft: "arrowleft",
  right: "arrowright",
  arrowright: "arrowright",
  pgup: "pageup",
  pageup: "pageup",
  pgdn: "pagedown",
  pgdown: "pagedown",
  pagedown: "pagedown",
  home: "home",
  end: "end",
  insert: "insert",
  ins: "insert",
  capslock: "capslock",
  plus: "+",
  minus: "-",
  comma: ",",
  period: ".",
  dot: ".",
  slash: "/",
  question: "?",
  semicolon: ";",
  quote: "'",
  backquote: "`",
  grave: "`",
  bracketleft: "[",
  bracketright: "]",
  backslash: "\\",
  equal: "=",
  equals: "=",
};

const MODIFIER_ALIASES: Readonly<
  Record<string, "mod" | "meta" | "ctrl" | "alt" | "shift">
> = {
  mod: "mod",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  super: "meta",
  win: "meta",
  windows: "meta",
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  opt: "alt",
  option: "alt",
  shift: "shift",
};

const CODE_TO_KEY: Readonly<Record<string, string>> = {
  Space: " ",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Enter: "enter",
  Escape: "escape",
  Backspace: "backspace",
  Tab: "tab",
  Delete: "delete",
  ArrowUp: "arrowup",
  ArrowDown: "arrowdown",
  ArrowLeft: "arrowleft",
  ArrowRight: "arrowright",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
};

const MODIFIER_ONLY_KEYS = new Set([
  "control",
  "ctrl",
  "shift",
  "alt",
  "altgraph",
  "meta",
  "os",
  "super",
  "hyper",
]);

/**
 * Normalizes a key name or `KeyboardEvent.key` into a canonical lowercase token.
 */
export function normalizeKeyToken(token: string): string {
  if (token === " ") {
    return " ";
  }
  const trimmed = token.trim();
  if (!trimmed) {
    return token.includes(" ") ? " " : "";
  }
  const lower = trimmed.toLowerCase();
  return KEY_ALIASES[lower] ?? lower;
}

/**
 * Normalizes a physical `KeyboardEvent.code` (e.g. `"KeyX"`, `"Digit1"`, `"Slash"`)
 * into a canonical key token for fallback matching (e.g. macOS Option+X producing `"≈"`).
 */
export function normalizeEventCode(code: string | undefined): string | null {
  if (!code) {
    return null;
  }
  if (code.startsWith("Key") && code.length === 4) {
    return code.slice(3).toLowerCase();
  }
  if (code.startsWith("Digit") && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith("Numpad") && code.length === 7) {
    const tail = code.slice(6);
    if (tail >= "0" && tail <= "9") {
      return tail;
    }
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    return code.toLowerCase();
  }
  return CODE_TO_KEY[code] ?? null;
}

/**
 * Returns `true` when `event.key` represents a bare modifier key press.
 */
export function isModifierOnlyKey(key: string): boolean {
  return MODIFIER_ONLY_KEYS.has(key.toLowerCase());
}

function parseSingleStep(stepRaw: string): ParsedKeyStep | null {
  const raw = stepRaw.trim();
  let mod = false;
  let meta = false;
  let ctrl = false;
  let alt = false;
  let shift = false;

  if (stepRaw === " ") {
    return {
      key: " ",
      mod,
      meta,
      ctrl,
      alt,
      shift,
      raw: stepRaw,
    };
  }

  if (raw === "") {
    return null;
  }

  if (raw === "+") {
    return {
      key: "+",
      mod,
      meta,
      ctrl,
      alt,
      shift,
      raw,
    };
  }

  let tokens: string[];
  if (raw.endsWith("++")) {
    const prefix = raw.slice(0, -2);
    if (!prefix) {
      return null;
    }
    const prefixParts = prefix.split("+");
    if (prefixParts.some((part) => part.length === 0)) {
      return null;
    }
    tokens = [...prefixParts, "+"];
  } else {
    const parts = raw.split("+");
    if (parts.some((part) => part.length === 0)) {
      return null;
    }
    tokens = parts;
  }

  let key = "";
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const lower = token.toLowerCase();
    const modifier = MODIFIER_ALIASES[lower];
    const isLast = i === tokens.length - 1;

    if (!isLast) {
      if (!modifier) {
        return null;
      }
      if (modifier === "mod") {
        if (mod) return null;
        mod = true;
      } else if (modifier === "meta") {
        if (meta) return null;
        meta = true;
      } else if (modifier === "ctrl") {
        if (ctrl) return null;
        ctrl = true;
      } else if (modifier === "alt") {
        if (alt) return null;
        alt = true;
      } else if (modifier === "shift") {
        if (shift) return null;
        shift = true;
      }
    } else if (modifier) {
      // Allow binding a modifier key itself (e.g. "shift", "ctrl", "mod", "ctrl+shift")
      if (
        (modifier === "mod" && mod) ||
        (modifier === "meta" && meta) ||
        (modifier === "ctrl" && ctrl) ||
        (modifier === "alt" && alt) ||
        (modifier === "shift" && shift)
      ) {
        return null;
      }
      key = modifier;
    } else {
      key = normalizeKeyToken(token);
      if (!key) {
        return null;
      }
    }
  }

  if (!key) {
    return null;
  }

  return {
    key,
    mod,
    meta,
    ctrl,
    alt,
    shift,
    raw,
  };
}

/**
 * Splits a single combo string (possibly a sequence/chord like `"g then h"` or `"mod+k mod+s"`)
 * into individual step strings. Returns `null` if sequence delimiters are malformed.
 */
function splitSequenceSteps(combo: string): string[] | null {
  if (combo === " ") {
    return [" "];
  }

  const trimmed = combo.trim();
  if (!trimmed) {
    return [];
  }

  // Reject dangling leading/trailing sequence delimiters ("then g", "g then", "> h", "g >")
  if (
    /^then(?:\s+|$)/i.test(trimmed) ||
    /\s+then$/i.test(trimmed) ||
    /^>\s+/.test(trimmed) ||
    /\s+>$/.test(trimmed)
  ) {
    return null;
  }

  // Replace explicit sequence delimiters ("then" or spaced ">") one by one
  // so consecutive delimiters like "g then then h" or "g > > h" produce empty segments.
  let withSentinels = trimmed;
  let prev = "";
  while (withSentinels !== prev) {
    prev = withSentinels;
    withSentinels = withSentinels
      .replace(/(^|\s|\0)then(?=\s|\0|$)/gi, "$1\0")
      .replace(/(^|\s|\0)>(?=\s|\0)/g, "$1\0");
  }

  // Normalize whitespace around "+" inside each segment so `"mod + k"` stays one step
  const segments = withSentinels.split("\0");
  const steps: string[] = [];

  for (const segment of segments) {
    const normalizedPlus = segment.trim().replace(/\s*\+\s*/g, "+");
    if (!normalizedPlus) {
      return null;
    }
    const parts = normalizedPlus.split(/\s+/).filter(Boolean);
    steps.push(...parts);
  }

  return steps;
}

/**
 * Splits a comma-separated list of combos without breaking `","` or `"mod+,"`.
 */
export function splitComboAliases(input: string): string[] {
  if (input === " ") {
    return [" "];
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed === ",") {
    return [","];
  }

  const result: string[] = [];
  let current = "";

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === ",") {
      const prevNonSpace = current.trimEnd();
      // Keep comma when it is the key right after "+" (e.g. "mod+," or "mod + ,")
      if (prevNonSpace.endsWith("+")) {
        current += ch;
      } else {
        const piece = current.trim();
        if (piece) {
          result.push(piece);
        }
        current = "";
      }
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail) {
    result.push(tail);
  }

  return result;
}

/**
 * Normalizes a string (with optional comma-separated aliases) or array of strings
 * into a flat list of individual combo alias strings.
 */
export function normalizeComboAliases(input: HotkeyComboInput): string[] {
  const rawList = typeof input === "string" ? [input] : input;
  const aliases: string[] = [];

  for (const item of rawList) {
    aliases.push(...splitComboAliases(item));
  }

  return aliases;
}

/**
 * Parses a single hotkey combo or multi-step sequence (e.g. `"mod+k"`, `"g then h"`, `"mod+k mod+s"`).
 */
export function parseHotkeyCombo(combo: string): ParsedHotkeyCombo {
  const stepStrings = splitSequenceSteps(combo);
  if (!stepStrings || stepStrings.length === 0) {
    return {
      steps: [],
      isSequence: false,
      raw: combo,
    };
  }

  const steps: ParsedKeyStep[] = [];
  for (const stepStr of stepStrings) {
    const parsed = parseSingleStep(stepStr);
    if (!parsed) {
      return {
        steps: [],
        isSequence: false,
        raw: combo,
      };
    }
    steps.push(parsed);
  }

  return {
    steps,
    isSequence: steps.length > 1,
    raw: combo,
  };
}

/**
 * Parses one or more hotkey combo inputs (string with optional comma-separated aliases, or string array).
 */
export function parseHotkeyCombos(input: HotkeyComboInput): ParsedHotkeyCombo[] {
  const aliases = normalizeComboAliases(input);
  const parsed: ParsedHotkeyCombo[] = [];

  for (const alias of aliases) {
    const combo = parseHotkeyCombo(alias);
    if (combo.steps.length > 0) {
      parsed.push(combo);
    }
  }

  return parsed;
}

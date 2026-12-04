import {
  isModifierOnlyKey,
  normalizeEventCode,
  normalizeKeyToken,
  parseHotkeyCombos,
} from "./parser";
import { detectPlatform } from "./platform";
import type {
  FormTagName,
  HotkeyBehaviorOptions,
  HotkeyComboInput,
  ParsedHotkeyCombo,
  ParsedKeyStep,
  Platform,
} from "./types";

export interface KeyboardEventLike {
  readonly key: string;
  readonly code?: string;
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
  readonly target?: EventTarget | null;
  readonly composedPath?: () => EventTarget[];
}

export interface EditableTargetOptions {
  enableOnFormTags?: boolean | readonly FormTagName[];
  enableOnContentEditable?: boolean;
}

export interface MatchHotkeyOptions
  extends HotkeyBehaviorOptions,
    EditableTargetOptions {
  platform?: Platform;
  /**
   * Check whether the event target is an editable element (input/textarea/select/contenteditable).
   * @default true
   */
  respectEditableTargets?: boolean;
}

const FORM_TAG_SET: ReadonlySet<string> = new Set<FormTagName>([
  "input",
  "textarea",
  "select",
]);

/**
 * Characters produced via Shift on standard keyboard layouts.
 * When a hotkey is defined directly as e.g. `"?"` or `"+"` without an explicit `shift+`,
 * pressing `Shift+/` (which emits `key: "?", shiftKey: true`) should still match.
 */
const SHIFTED_CHARACTERS = new Set([
  "!",
  "@",
  "#",
  "$",
  "%",
  "^",
  "&",
  "*",
  "(",
  ")",
  "_",
  "+",
  "{",
  "}",
  "|",
  ":",
  '"',
  "<",
  ">",
  "?",
  "~",
]);

function isElementLike(target: unknown): target is Element {
  return (
    typeof target === "object" &&
    target !== null &&
    "tagName" in target &&
    typeof (target as { tagName?: unknown }).tagName === "string"
  );
}

function isContentEditableElement(el: Element): boolean {
  if ("isContentEditable" in el && (el as HTMLElement).isContentEditable) {
    return true;
  }

  if (typeof el.getAttribute === "function") {
    const attr = el.getAttribute("contenteditable");
    if (attr === "" || attr === "true" || attr === "plaintext-only") {
      return true;
    }
  }

  if (typeof el.closest === "function") {
    const ancestor = el.closest(
      '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
    );
    if (ancestor) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the effective event target, accounting for Shadow DOM via `composedPath()`.
 */
export function resolveEventTarget(
  event: Pick<KeyboardEventLike, "target" | "composedPath">,
): EventTarget | null {
  if (typeof event.composedPath === "function") {
    const path = event.composedPath();
    if (path && path.length > 0) {
      return path[0] ?? event.target ?? null;
    }
  }
  return event.target ?? null;
}

/**
 * Returns `true` if `target` is an editable form element (`<input>`, `<textarea>`, `<select>`)
 * or a `contenteditable` element.
 */
export function isEditableTarget(target: EventTarget | null | undefined): boolean {
  if (!isElementLike(target)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  if (FORM_TAG_SET.has(tag)) {
    return true;
  }
  return isContentEditableElement(target);
}

/**
 * Returns `true` when an editable target should block a hotkey from firing,
 * taking `enableOnFormTags` and `enableOnContentEditable` into account.
 */
export function isTargetBlocked(
  target: EventTarget | null | undefined,
  options?: EditableTargetOptions,
): boolean {
  if (!isElementLike(target)) {
    return false;
  }

  const tag = target.tagName.toLowerCase();
  if (FORM_TAG_SET.has(tag)) {
    const allowed = options?.enableOnFormTags ?? false;
    if (allowed === true) {
      return false;
    }
    if (Array.isArray(allowed)) {
      return !allowed
        .map((t) => t.toLowerCase())
        .includes(tag);
    }
    return true;
  }

  if (isContentEditableElement(target)) {
    return !(options?.enableOnContentEditable ?? false);
  }

  return false;
}

/**
 * Returns `true` if a hotkey's scopes match the currently active scopes.
 * - Omitted/empty `hotkeyScopes` default to `["global"]`.
 * - `"*"` in either list acts as a wildcard matching all scopes.
 */
export function isScopeActive(
  hotkeyScopes: readonly string[] | undefined,
  activeScopes: readonly string[],
): boolean {
  if (activeScopes.includes("*")) {
    return true;
  }
  const effectiveScopes =
    hotkeyScopes && hotkeyScopes.length > 0 ? hotkeyScopes : ["global"];

  if (effectiveScopes.includes("*")) {
    return true;
  }

  return effectiveScopes.some((scope) => activeScopes.includes(scope));
}

/**
 * Matches a single `KeyboardEvent` against a parsed `ParsedKeyStep`.
 */
export function matchesHotkeyStep(
  event: KeyboardEventLike,
  step: ParsedKeyStep,
  options?: { platform?: Platform },
): boolean {
  if (!step.key) {
    return false;
  }

  if (event.isComposing || event.key === "Process" || event.keyCode === 229) {
    return false;
  }

  const platform = options?.platform ?? detectPlatform();
  const expectedMeta = step.meta || (step.mod && platform === "mac");
  const expectedCtrl = step.ctrl || (step.mod && platform !== "mac");
  const expectedAlt = step.alt;
  const expectedShift = step.shift;

  const actualMeta = Boolean(event.metaKey);
  const actualCtrl = Boolean(event.ctrlKey);
  const actualAlt = Boolean(event.altKey);
  const actualShift = Boolean(event.shiftKey);

  if (actualMeta !== expectedMeta) return false;
  if (actualCtrl !== expectedCtrl) return false;
  if (actualAlt !== expectedAlt) return false;

  if (expectedShift) {
    if (!actualShift) return false;
  } else if (actualShift && !SHIFTED_CHARACTERS.has(step.key)) {
    return false;
  }

  const normalizedEventKey = normalizeKeyToken(event.key);
  if (normalizedEventKey === step.key) {
    return true;
  }

  // Fallback to physical event.code for Alt/Option-transformed characters on macOS
  // (e.g. Option+X -> key: "≈", code: "KeyX") and Shift-transformed punctuation
  // (e.g. "shift+/" -> key: "?", code: "Slash") or Dead keys.
  const shouldCheckCode =
    actualAlt ||
    (actualShift && expectedShift) ||
    event.key === "Dead" ||
    event.key === "Unidentified";

  if (shouldCheckCode && event.code) {
    const codeKey = normalizeEventCode(event.code);
    if (codeKey === step.key) {
      return true;
    }
  }

  return false;
}

function isParsedCombo(value: unknown): value is ParsedHotkeyCombo {
  return (
    typeof value === "object" &&
    value !== null &&
    "steps" in value &&
    Array.isArray((value as { steps?: unknown }).steps)
  );
}

/**
 * Checks whether a `KeyboardEvent` matches a single-step hotkey combo (or any alias in a list).
 * Respects IME composition, key repeat suppression, and editable-target guards.
 */
export function matchesHotkeyEvent(
  event: KeyboardEventLike,
  combo: HotkeyComboInput | ParsedHotkeyCombo,
  options?: MatchHotkeyOptions,
): boolean {
  if (event.isComposing || event.key === "Process" || event.keyCode === 229) {
    return false;
  }

  if (event.repeat && !options?.allowRepeat) {
    return false;
  }

  if (options?.respectEditableTargets !== false) {
    const target = resolveEventTarget(event);
    if (isTargetBlocked(target, options)) {
      return false;
    }
  }

  const parsedCombos = isParsedCombo(combo)
    ? [combo]
    : parseHotkeyCombos(combo);

  return parsedCombos.some(
    (parsed) =>
      parsed.steps.length === 1 &&
      matchesHotkeyStep(event, parsed.steps[0]!, { platform: options?.platform }),
  );
}

export interface SequenceCandidate<T = unknown> {
  readonly key: string;
  readonly combo: ParsedHotkeyCombo;
  readonly payload: T;
  readonly options?: MatchHotkeyOptions;
}

export interface SequenceTrackerOptions {
  /** Max time in milliseconds between consecutive steps in a sequence. @default 1000 */
  timeoutMs?: number;
  /** Clock function (injectable for deterministic testing). @default Date.now */
  now?: () => number;
}

export interface SequenceTracker {
  /**
   * Processes a `keydown` event against all active multi-step sequence candidates.
   * Returns any candidates whose final step completed on this event.
   */
  feed<T>(
    event: KeyboardEventLike,
    candidates: readonly SequenceCandidate<T>[],
    platform?: Platform,
  ): T[];
  /** Clears all in-progress sequences. */
  reset(): void;
  /** Number of currently active in-progress sequence cursors. */
  readonly pendingCount: number;
}

interface PendingCursor {
  stepIndex: number;
  updatedAt: number;
}

/**
 * Creates a stateful tracker for multi-step chord/sequence shortcuts
 * (e.g. `"g then h"`, `"mod+k mod+s"`), supporting overlapping prefixes and timeouts.
 */
export function createSequenceTracker(
  options?: SequenceTrackerOptions,
): SequenceTracker {
  const timeoutMs = options?.timeoutMs ?? 1000;
  const now = options?.now ?? Date.now;
  let cursors = new Map<string, PendingCursor>();

  return {
    get pendingCount() {
      return cursors.size;
    },

    reset() {
      cursors.clear();
    },

    feed<T>(
      event: KeyboardEventLike,
      candidates: readonly SequenceCandidate<T>[],
      platform?: Platform,
    ): T[] {
      if (event.isComposing || event.key === "Process" || event.keyCode === 229) {
        return [];
      }

      // Bare modifier presses must not advance or break an in-progress sequence
      if (isModifierOnlyKey(event.key)) {
        return [];
      }

      const timestamp = now();
      const matched: T[] = [];
      const nextCursors = new Map<string, PendingCursor>();
      const target = resolveEventTarget(event);

      for (const candidate of candidates) {
        const { combo, key, payload, options: itemOpts } = candidate;
        if (combo.steps.length <= 1) {
          continue;
        }

        if (event.repeat && !itemOpts?.allowRepeat) {
          continue;
        }

        if (
          itemOpts?.respectEditableTargets !== false &&
          isTargetBlocked(target, itemOpts)
        ) {
          continue;
        }

        const resolvedPlatform = itemOpts?.platform ?? platform;
        const existing = cursors.get(key);
        const isAlive =
          existing !== undefined && timestamp - existing.updatedAt <= timeoutMs;
        const currentIndex = isAlive ? existing.stepIndex : 0;
        const expectedStep = combo.steps[currentIndex];

        if (
          expectedStep &&
          matchesHotkeyStep(event, expectedStep, { platform: resolvedPlatform })
        ) {
          const nextIndex = currentIndex + 1;
          if (nextIndex >= combo.steps.length) {
            matched.push(payload);
          } else {
            nextCursors.set(key, { stepIndex: nextIndex, updatedAt: timestamp });
          }
          continue;
        }

        // If mid-sequence failed, allow restarting from step 0 on the same keypress
        if (currentIndex > 0) {
          const firstStep = combo.steps[0];
          if (
            firstStep &&
            matchesHotkeyStep(event, firstStep, { platform: resolvedPlatform })
          ) {
            nextCursors.set(key, { stepIndex: 1, updatedAt: timestamp });
          }
        }
      }

      // Once any sequence completes, clear all pending prefixes cleanly
      if (matched.length > 0) {
        cursors = new Map();
      } else {
        cursors = nextCursors;
      }

      return matched;
    },
  };
}

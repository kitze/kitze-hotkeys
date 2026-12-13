import * as React from "react";

import { normalizeComboAliases } from "../core/parser";
import type { FormTagName, HotkeyDefinition } from "../core/types";

export type HotkeyEventTarget =
  | Window
  | Document
  | HTMLElement
  | React.RefObject<HTMLElement | null>
  | null
  | undefined;

export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

/**
 * Keeps a ref synchronized with the latest committed value via a commit-phase
 * layout effect, avoiding render-phase ref mutations that can leak uncommitted
 * React concurrent renders into active native DOM listeners.
 */
export function useCommittedRef<T>(value: T): React.RefObject<T> {
  const ref = React.useRef<T>(value);
  useIsomorphicLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Runs an effect only when semantic dependencies change, comparing after commit
 * without mutating refs during render. Cleanly supports React StrictMode.
 */
export function useSemanticEffect<T>(
  effect: () => void | (() => void),
  deps: T,
  isEqual: (prev: T, next: T) => boolean,
): void {
  const stateRef = React.useRef<{
    initialized: boolean;
    deps: T;
    cleanup: void | (() => void);
  }>({
    initialized: false,
    deps,
    cleanup: undefined,
  });

  React.useEffect(() => {
    const state = stateRef.current;
    if (state.initialized && isEqual(state.deps, deps)) {
      return;
    }
    state.cleanup?.();
    state.cleanup = undefined;
    state.deps = deps;
    state.initialized = true;
    state.cleanup = effect();
  });

  React.useEffect(() => {
    return () => {
      const state = stateRef.current;
      state.cleanup?.();
      state.cleanup = undefined;
      state.initialized = false;
    };
  }, []);
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function resolveListenerTarget(
  target: HotkeyEventTarget,
): EventTarget | null {
  if (target === null) {
    return null;
  }
  if (target === undefined) {
    return typeof window !== "undefined" ? window : null;
  }
  if (typeof target === "object" && "current" in target) {
    return target.current ?? null;
  }
  return target;
}

export function normalizeKeysList(keys: string | readonly string[]): readonly string[] {
  return normalizeComboAliases(keys);
}

export function serializeStringArray(values: readonly string[] | undefined): string {
  if (!values || values.length === 0) {
    return "";
  }
  return values.join("\0");
}

export function serializeScopeSet(scopes: readonly string[] | undefined): string {
  if (!scopes || scopes.length === 0) {
    return "";
  }
  return Array.from(new Set(scopes)).sort().join("\0");
}

export function areStringArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function areFormTagsEqual(
  a: boolean | readonly FormTagName[] | undefined,
  b: boolean | readonly FormTagName[] | undefined,
): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return areStringArraysEqual(a, b);
  }
  return false;
}

export function areMetaEqual(
  a: Readonly<Record<string, unknown>> | undefined,
  b: Readonly<Record<string, unknown>> | undefined,
): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !Object.is(a[key], b[key])
    ) {
      return false;
    }
  }
  return true;
}

export function areHotkeyDefinitionsEqual(
  a: readonly HotkeyDefinition[],
  b: readonly HotkeyDefinition[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const left = a[i]!;
    const right = b[i]!;
    if (left === right) continue;
    if (
      left.id !== right.id ||
      left.primaryKey !== right.primaryKey ||
      left.label !== right.label ||
      left.description !== right.description ||
      left.category !== right.category ||
      left.disabled !== right.disabled ||
      left.preventDefault !== right.preventDefault ||
      left.stopPropagation !== right.stopPropagation ||
      left.enableOnContentEditable !== right.enableOnContentEditable ||
      left.allowRepeat !== right.allowRepeat ||
      left.showInCommandPalette !== right.showInCommandPalette ||
      left.showInCheatsheet !== right.showInCheatsheet ||
      !areStringArraysEqual(left.keys, right.keys) ||
      !areStringArraysEqual(left.keywords, right.keywords) ||
      !areStringArraysEqual(left.scopes, right.scopes) ||
      !areFormTagsEqual(left.enableOnFormTags, right.enableOnFormTags) ||
      !areMetaEqual(left.meta, right.meta)
    ) {
      return false;
    }
  }
  return true;
}

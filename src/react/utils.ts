import type * as React from "react";

export type HotkeyEventTarget =
  | Window
  | Document
  | HTMLElement
  | React.RefObject<HTMLElement | null>
  | null
  | undefined;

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
  return typeof keys === "string" ? [keys] : [...keys];
}

export function serializeStringArray(values: readonly string[] | undefined): string {
  if (!values || values.length === 0) {
    return "";
  }
  return values.join("\0");
}

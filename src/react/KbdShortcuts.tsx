import * as React from "react";

import { splitShortcutTokens } from "../core/format";
import type { HotkeyDisplayStyle, Platform } from "../core/types";
import { usePlatform } from "./context";
import { Kbd, type KbdSize, type KbdVariant } from "./Kbd";
import { cx } from "./utils";

export interface KbdShortcutsClassNames {
  root?: string;
  step?: string;
  key?: string;
  separator?: string;
  sequenceSeparator?: string;
}

export interface KbdShortcutsProps
  extends Omit<React.ComponentPropsWithoutRef<"span">, "children"> {
  /**
   * Combo string (e.g. `"mod+k"`, `"g then h"`) or explicit list of key tokens (e.g. `["mod", "k"]`).
   */
  keys?: string | readonly string[];
  /**
   * Alias for `keys` (convenient when migrating from array-based shortcut props).
   */
  shortcuts?: string | readonly string[];
  /** Explicit OS platform override. */
  platform?: Platform;
  /** Symbol vs text formatting style override. */
  displayStyle?: HotkeyDisplayStyle;
  /**
   * Separator rendered between keys inside a single combo step.
   * - Omit for OS-idiomatic default (`null` on macOS symbol mode, `"+"` on Windows/Linux or text mode).
   * - Pass `null` to omit separators on all platforms.
   * - Pass a string/node (e.g. `"+"`) to force a separator on all platforms.
   */
  separator?: React.ReactNode | null;
  /**
   * Separator rendered between steps of a chord/sequence (e.g. `"g then h"`).
   * @default "then"
   */
  sequenceSeparator?: React.ReactNode;
  /** Keycap size preset. @default "md" */
  size?: KbdSize;
  /** Keycap visual variant. @default "default" */
  variant?: KbdVariant;
  /** Fine-grained slot class overrides. */
  classNames?: KbdShortcutsClassNames;
}

/**
 * Splits a compact shortcut string (such as `"⌘⇧P"`, `"mod+k"`, or `"Ctrl+K"`)
 * or token array into flat OS-formatted key tokens.
 */
export function menuShortcutKeys(
  shortcut: string | readonly string[],
  options?: { platform?: Platform; style?: HotkeyDisplayStyle },
): string[] {
  const steps = splitShortcutTokens(shortcut, options);
  return steps.flat();
}

/**
 * Renders an OS-aware keyboard shortcut combo or multi-step sequence as `<Kbd />` keycaps.
 */
export function KbdShortcuts({
  keys,
  shortcuts,
  platform,
  displayStyle,
  separator,
  sequenceSeparator = "then",
  size = "md",
  variant = "default",
  className,
  classNames,
  ...rest
}: KbdShortcutsProps): React.ReactElement | null {
  const resolvedPlatform = usePlatform(platform);
  const input = keys ?? shortcuts;

  if (!input || (Array.isArray(input) && input.length === 0)) {
    return null;
  }

  const effectiveStyle: HotkeyDisplayStyle =
    displayStyle ?? (resolvedPlatform === "mac" ? "symbols" : "text");

  const steps = splitShortcutTokens(input, {
    platform: resolvedPlatform,
    style: effectiveStyle,
  });

  if (steps.length === 0) {
    return null;
  }

  const resolvedSeparator =
    separator !== undefined
      ? separator
      : resolvedPlatform === "mac" && effectiveStyle === "symbols"
        ? null
        : "+";

  return (
    <span
      data-slot="kbd-shortcuts"
      data-platform={resolvedPlatform}
      className={cx(
        "inline-flex items-center gap-1",
        className,
        classNames?.root,
      )}
      {...rest}
    >
      {steps.map((stepTokens, stepIndex) => (
        <React.Fragment key={`step-${stepIndex}`}>
          <span
            data-slot="kbd-shortcuts-step"
            className={cx("inline-flex items-center gap-1", classNames?.step)}
          >
            {stepTokens.map((token, tokenIndex) => (
              <React.Fragment key={`${stepIndex}-${token}-${tokenIndex}`}>
                <Kbd
                  format={false}
                  platform={resolvedPlatform}
                  displayStyle={effectiveStyle}
                  size={size}
                  variant={variant}
                  className={classNames?.key}
                >
                  {token}
                </Kbd>
                {resolvedSeparator !== null &&
                  tokenIndex < stepTokens.length - 1 && (
                    <span
                      aria-hidden="true"
                      data-slot="kbd-shortcuts-separator"
                      className={cx(
                        "text-xs opacity-60 select-none",
                        classNames?.separator,
                      )}
                    >
                      {resolvedSeparator}
                    </span>
                  )}
              </React.Fragment>
            ))}
          </span>
          {sequenceSeparator !== null &&
            sequenceSeparator !== undefined &&
            stepIndex < steps.length - 1 && (
              <span
                aria-hidden="true"
                data-slot="kbd-shortcuts-sequence-separator"
                className={cx(
                  "px-0.5 text-[11px] opacity-60 select-none",
                  classNames?.sequenceSeparator,
                )}
              >
                {sequenceSeparator}
              </span>
            )}
        </React.Fragment>
      ))}
    </span>
  );
}

export interface MenuShortcutProps
  extends Omit<React.ComponentPropsWithoutRef<"span">, "children"> {
  /** Shortcut combo (`"mod+k"`), Mac glyph string (`"⌘K"`), or key array (`["mod", "k"]`). */
  shortcut: string | readonly string[];
  /** Use current destructive text color instead of muted color. */
  destructive?: boolean;
  /** Explicit OS platform override. */
  platform?: Platform;
  /** Symbol vs text display style override. */
  displayStyle?: HotkeyDisplayStyle;
  /** Keycap size preset. @default "sm" */
  size?: KbdSize;
  /** Fine-grained slot class overrides. */
  classNames?: KbdShortcutsClassNames;
}

/**
 * Compact, right-aligned shortcut indicator tailored for dropdown menus and command palette rows.
 */
export function MenuShortcut({
  shortcut,
  destructive = false,
  platform,
  displayStyle,
  size = "sm",
  className,
  classNames,
  ...rest
}: MenuShortcutProps): React.ReactElement | null {
  return (
    <KbdShortcuts
      keys={shortcut}
      platform={platform}
      displayStyle={displayStyle}
      separator={null}
      size={size}
      variant="outline"
      data-slot="menu-shortcut"
      data-destructive={destructive ? "true" : undefined}
      className={cx(
        "ml-auto shrink-0 gap-1",
        destructive ? "text-current" : "opacity-75",
        className,
      )}
      classNames={{
        ...classNames,
        key: cx("min-w-5 border-current/20 bg-transparent text-current", classNames?.key),
      }}
      {...rest}
    />
  );
}

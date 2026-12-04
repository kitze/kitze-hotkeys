import * as React from "react";

import { formatKeyToken } from "../core/format";
import type { HotkeyDisplayStyle, Platform } from "../core/types";
import { usePlatform } from "./context";
import { cx } from "./utils";

export type KbdSize = "sm" | "md" | "lg";

export type KbdVariant = "default" | "outline" | "subtle" | "ghost";

export interface KbdProps
  extends Omit<React.ComponentPropsWithoutRef<"kbd">, "children"> {
  /**
   * Raw key token to format OS-aware (e.g. `"mod"`, `"alt"`, `"shift"`, `"enter"`, `"k"`).
   * Takes precedence over `children` when provided.
   */
  keyName?: string;
  /**
   * Key label or custom React node. When a plain string is passed and `format` is `true`
   * (default), it is automatically formatted for the active OS platform.
   */
  children?: React.ReactNode;
  /** Explicit OS platform override (`"mac" | "windows" | "linux"`). */
  platform?: Platform;
  /** Symbol vs text display style override. */
  displayStyle?: HotkeyDisplayStyle;
  /**
   * Format string tokens using `formatKeyToken`. Set to `false` to render raw text verbatim.
   * @default true
   */
  format?: boolean;
  /** Keycap size preset. @default "md" */
  size?: KbdSize;
  /** Visual style preset. @default "default" */
  variant?: KbdVariant;
}

const SIZE_CLASSES: Readonly<Record<KbdSize, string>> = {
  sm: "h-4 min-w-4 px-1 text-[10px]",
  md: "h-5 min-w-5 px-1.5 text-[11px]",
  lg: "h-6 min-w-6 px-2 text-xs",
};

const VARIANT_CLASSES: Readonly<Record<KbdVariant, string>> = {
  default:
    "border border-neutral-300 bg-neutral-100 text-neutral-700 shadow-[0_1px_0_rgba(0,0,0,0.08)] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200",
  outline:
    "border border-current/25 bg-transparent text-current",
  subtle:
    "border border-transparent bg-neutral-100 text-neutral-600 dark:bg-neutral-800/80 dark:text-neutral-300",
  ghost:
    "border border-transparent bg-transparent text-current opacity-80",
};

/**
 * OS-aware single keyboard keycap (`<kbd>`).
 *
 * Automatically formats tokens like `"mod"`, `"alt"`, `"shift"`, and `"enter"` for
 * macOS (`⌘`, `⌥`, `⇧`, `↵`) vs Windows/Linux (`Ctrl`, `Alt`, `Shift`, `↵`),
 * inheriting `platform` from `<HotkeyProvider>` when mounted inside one.
 */
export function Kbd({
  keyName,
  children,
  platform,
  displayStyle,
  format = true,
  size = "md",
  variant = "default",
  className,
  ...rest
}: KbdProps): React.ReactElement {
  const resolvedPlatform = usePlatform(platform);

  let content: React.ReactNode = children;
  if (keyName !== undefined) {
    content = format
      ? formatKeyToken(keyName, {
          platform: resolvedPlatform,
          style: displayStyle,
        })
      : keyName;
  } else if (format && typeof children === "string") {
    content = formatKeyToken(children, {
      platform: resolvedPlatform,
      style: displayStyle,
    });
  }

  return (
    <kbd
      data-slot="kbd"
      data-size={size}
      data-variant={variant}
      data-platform={resolvedPlatform}
      className={cx(
        "pointer-events-none inline-flex items-center justify-center rounded font-mono leading-none font-medium select-none",
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {content}
    </kbd>
  );
}

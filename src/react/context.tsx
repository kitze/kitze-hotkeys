import * as React from "react";

import { toCommandItems } from "../core/command-palette";
import {
  createSequenceTracker,
  isScopeActive,
  matchesHotkeyEvent,
} from "../core/matcher";
import type { SequenceCandidate } from "../core/matcher";
import { parseHotkeyCombos } from "../core/parser";
import { detectPlatform } from "../core/platform";
import type {
  CommandItem,
  FormTagName,
  HotkeyBehaviorOptions,
  HotkeyComboInput,
  HotkeyDefinition,
  HotkeyHandler,
  ParsedHotkeyCombo,
  Platform,
  ToCommandItemsOptions,
} from "../core/types";
import {
  normalizeKeysList,
  resolveListenerTarget,
  type HotkeyEventTarget,
} from "./utils";

export interface RegisteredHotkey extends HotkeyDefinition {
  readonly registrationId: string;
  readonly enabled: boolean;
  readonly handler?: HotkeyHandler;
}

export interface HotkeyRegistrationInput extends HotkeyBehaviorOptions {
  /** Logical hotkey id (used in command palette and cheatsheet). */
  id?: string;
  keys: HotkeyComboInput;
  label?: string;
  description?: string;
  category?: string;
  keywords?: readonly string[];
  scopes?: readonly string[];
  enabled?: boolean;
  disabled?: boolean;
  showInCommandPalette?: boolean;
  showInCheatsheet?: boolean;
  meta?: Readonly<Record<string, unknown>>;
  /** Live ref to the handler function so updates never force re-registration. */
  handlerRef?: React.RefObject<HotkeyHandler | undefined>;
  /** Direct handler (used for imperative `register()` calls). */
  handler?: HotkeyHandler;
  /**
   * When `true`, the entry is exposed in the live registry (cheatsheet/command palette),
   * while a separate scoped listener handles DOM events (e.g. custom `target` ref).
   */
  skipProviderListener?: boolean;
}

interface InternalRegistryEntry {
  registrationId: string;
  id: string;
  keys: readonly string[];
  primaryKey: string;
  parsedCombos: readonly ParsedHotkeyCombo[];
  label: string;
  description?: string;
  category: string;
  keywords: readonly string[];
  scopes?: readonly string[];
  preventDefault?: boolean;
  stopPropagation?: boolean;
  enableOnFormTags?: boolean | readonly FormTagName[];
  enableOnContentEditable?: boolean;
  allowRepeat?: boolean;
  enabled: boolean;
  disabled: boolean;
  showInCommandPalette: boolean;
  showInCheatsheet: boolean;
  meta?: Readonly<Record<string, unknown>>;
  handlerRef?: React.RefObject<HotkeyHandler | undefined>;
  handler?: HotkeyHandler;
  skipProviderListener: boolean;
}

export interface HotkeyRegistryContextValue {
  /** Live snapshot of all currently registered hotkeys. */
  readonly hotkeys: readonly RegisteredHotkey[];
  /** Currently active scopes. */
  readonly activeScopes: readonly string[];
  /** Effective OS platform (`"mac" | "windows" | "linux"`). */
  readonly platform: Platform;
  /** Global enabled toggle. */
  readonly enabled: boolean;
  /** Replace the active scopes (uncontrolled mode). */
  setActiveScopes: (scopes: readonly string[]) => void;
  /** Add a scope to the active scopes (uncontrolled mode). */
  enableScope: (scope: string) => void;
  /** Remove a scope from the active scopes (uncontrolled mode). */
  disableScope: (scope: string) => void;
  /** Toggle a scope on/off (uncontrolled mode). */
  toggleScope: (scope: string) => void;
  /** Convert live registered hotkeys into headless command-palette items. */
  getCommandItems: (options?: ToCommandItemsOptions) => CommandItem[];
  /** Register a hotkey entry in the live registry and return an unregister cleanup function. */
  register: (input: HotkeyRegistrationInput) => () => void;
}

export interface HotkeyProviderProps extends HotkeyBehaviorOptions {
  children: React.ReactNode;
  /** Explicit platform override (ideal for SSR and deterministic tests). */
  platform?: Platform;
  /** Controlled list of active scopes. */
  activeScopes?: readonly string[];
  /** Initial scopes when uncontrolled. @default ["global"] */
  defaultScopes?: readonly string[];
  /** Global kill switch for hotkey execution. @default true */
  enabled?: boolean;
  /** Timeout in ms between steps of a sequence shortcut. @default 1000 */
  sequenceTimeoutMs?: number;
  /** Event target to attach the global `keydown` listener to. Defaults to `window`. */
  target?: HotkeyEventTarget;
}

const HotkeyRegistryContext =
  React.createContext<HotkeyRegistryContextValue | null>(null);

function toPublicEntry(entry: InternalRegistryEntry): RegisteredHotkey {
  const invokeHandler: HotkeyHandler | undefined =
    entry.handlerRef || entry.handler
      ? (event) => {
          const fn = entry.handlerRef?.current ?? entry.handler;
          fn?.(event);
        }
      : undefined;

  return {
    registrationId: entry.registrationId,
    id: entry.id,
    keys: entry.keys,
    primaryKey: entry.primaryKey,
    label: entry.label,
    description: entry.description,
    category: entry.category,
    keywords: entry.keywords,
    scopes: entry.scopes,
    preventDefault: entry.preventDefault,
    stopPropagation: entry.stopPropagation,
    enableOnFormTags: entry.enableOnFormTags,
    enableOnContentEditable: entry.enableOnContentEditable,
    allowRepeat: entry.allowRepeat,
    enabled: entry.enabled,
    disabled: entry.disabled,
    showInCommandPalette: entry.showInCommandPalette,
    showInCheatsheet: entry.showInCheatsheet,
    meta: entry.meta,
    handler: invokeHandler,
  };
}

let registrationCounter = 0;

/**
 * Provides a live hotkey registry, centralized `keydown` listener (with chord/sequence support
 * and scope management), and OS platform context for hooks and `<Kbd*>` components.
 */
export function HotkeyProvider({
  children,
  platform: platformProp,
  activeScopes: controlledScopes,
  defaultScopes = ["global"],
  enabled = true,
  sequenceTimeoutMs = 1000,
  preventDefault: defaultPreventDefault = true,
  stopPropagation: defaultStopPropagation = false,
  enableOnFormTags: defaultEnableOnFormTags = false,
  enableOnContentEditable: defaultEnableOnContentEditable = false,
  allowRepeat: defaultAllowRepeat = false,
  target,
}: HotkeyProviderProps): React.ReactElement {
  const [uncontrolledScopes, setUncontrolledScopes] = React.useState<
    readonly string[]
  >(() => [...defaultScopes]);
  const [hotkeys, setHotkeys] = React.useState<readonly RegisteredHotkey[]>([]);

  const entriesRef = React.useRef<Map<string, InternalRegistryEntry>>(new Map());

  const activeScopes = controlledScopes ?? uncontrolledScopes;
  const resolvedPlatform = React.useMemo<Platform>(
    () => platformProp ?? detectPlatform(),
    [platformProp],
  );

  // Keep latest config values in a ref so the DOM listener stays stable
  const configRef = React.useRef({
    activeScopes,
    platform: resolvedPlatform,
    enabled,
    defaultPreventDefault,
    defaultStopPropagation,
    defaultEnableOnFormTags,
    defaultEnableOnContentEditable,
    defaultAllowRepeat,
  });
  configRef.current = {
    activeScopes,
    platform: resolvedPlatform,
    enabled,
    defaultPreventDefault,
    defaultStopPropagation,
    defaultEnableOnFormTags,
    defaultEnableOnContentEditable,
    defaultAllowRepeat,
  };

  const syncSnapshot = React.useCallback(() => {
    const snapshot = Array.from(entriesRef.current.values()).map(toPublicEntry);
    setHotkeys(snapshot);
  }, []);

  const register = React.useCallback(
    (input: HotkeyRegistrationInput): (() => void) => {
      registrationCounter += 1;
      const registrationId = `hk_${registrationCounter}`;
      const keys = normalizeKeysList(input.keys);
      const primaryKey = keys[0] ?? "";
      const parsedCombos = parseHotkeyCombos(keys);

      const entry: InternalRegistryEntry = {
        registrationId,
        id: input.id ?? registrationId,
        keys,
        primaryKey,
        parsedCombos,
        label: input.label ?? primaryKey,
        description: input.description,
        category: input.category ?? "General",
        keywords: input.keywords ? [...input.keywords] : [],
        scopes: input.scopes ? [...input.scopes] : undefined,
        preventDefault: input.preventDefault,
        stopPropagation: input.stopPropagation,
        enableOnFormTags: input.enableOnFormTags,
        enableOnContentEditable: input.enableOnContentEditable,
        allowRepeat: input.allowRepeat,
        enabled: input.enabled ?? true,
        disabled: Boolean(input.disabled),
        showInCommandPalette: input.showInCommandPalette ?? true,
        showInCheatsheet: input.showInCheatsheet ?? true,
        meta: input.meta,
        handlerRef: input.handlerRef,
        handler: input.handler,
        skipProviderListener: Boolean(input.skipProviderListener),
      };

      entriesRef.current.set(registrationId, entry);
      syncSnapshot();

      return () => {
        if (entriesRef.current.delete(registrationId)) {
          syncSnapshot();
        }
      };
    },
    [syncSnapshot],
  );

  const setActiveScopes = React.useCallback((scopes: readonly string[]) => {
    setUncontrolledScopes(Array.from(new Set(scopes)));
  }, []);

  const enableScope = React.useCallback((scope: string) => {
    setUncontrolledScopes((prev) =>
      prev.includes(scope) ? prev : [...prev, scope],
    );
  }, []);

  const disableScope = React.useCallback((scope: string) => {
    setUncontrolledScopes((prev) => prev.filter((s) => s !== scope));
  }, []);

  const toggleScope = React.useCallback((scope: string) => {
    setUncontrolledScopes((prev) =>
      prev.includes(scope)
        ? prev.filter((s) => s !== scope)
        : [...prev, scope],
    );
  }, []);

  React.useEffect(() => {
    const listenerTarget = resolveListenerTarget(target);
    if (!listenerTarget) {
      return;
    }

    const tracker = createSequenceTracker({ timeoutMs: sequenceTimeoutMs });

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const cfg = configRef.current;
      if (!cfg.enabled) {
        return;
      }

      const sequenceCandidates: SequenceCandidate<InternalRegistryEntry>[] = [];
      const triggered = new Set<string>();

      const fireEntry = (entry: InternalRegistryEntry) => {
        if (triggered.has(entry.registrationId)) {
          return;
        }
        triggered.add(entry.registrationId);

        const shouldPreventDefault =
          entry.preventDefault ?? cfg.defaultPreventDefault;
        const shouldStopPropagation =
          entry.stopPropagation ?? cfg.defaultStopPropagation;

        if (shouldPreventDefault) {
          event.preventDefault();
        }
        if (shouldStopPropagation) {
          event.stopPropagation();
        }

        const fn = entry.handlerRef?.current ?? entry.handler;
        fn?.(event);
      };

      for (const entry of entriesRef.current.values()) {
        if (
          entry.skipProviderListener ||
          !entry.enabled ||
          entry.disabled ||
          !isScopeActive(entry.scopes, cfg.activeScopes)
        ) {
          continue;
        }

        const matchOpts = {
          platform: cfg.platform,
          enableOnFormTags:
            entry.enableOnFormTags ?? cfg.defaultEnableOnFormTags,
          enableOnContentEditable:
            entry.enableOnContentEditable ?? cfg.defaultEnableOnContentEditable,
          allowRepeat: entry.allowRepeat ?? cfg.defaultAllowRepeat,
        };

        for (let i = 0; i < entry.parsedCombos.length; i++) {
          const combo = entry.parsedCombos[i]!;
          if (combo.steps.length > 1) {
            sequenceCandidates.push({
              key: `${entry.registrationId}:${i}`,
              combo,
              payload: entry,
              options: matchOpts,
            });
          } else if (matchesHotkeyEvent(event, combo, matchOpts)) {
            fireEntry(entry);
            break;
          }
        }
      }

      if (sequenceCandidates.length > 0) {
        const matchedEntries = tracker.feed(
          event,
          sequenceCandidates,
          cfg.platform,
        );
        for (const entry of matchedEntries) {
          fireEntry(entry);
        }
      }
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    return () => {
      listenerTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
  }, [target, sequenceTimeoutMs]);

  const getCommandItems = React.useCallback(
    (options?: ToCommandItemsOptions): CommandItem[] =>
      toCommandItems(hotkeys, undefined, {
        platform: resolvedPlatform,
        scopes: activeScopes,
        ...options,
      }),
    [hotkeys, resolvedPlatform, activeScopes],
  );

  const contextValue = React.useMemo<HotkeyRegistryContextValue>(
    () => ({
      hotkeys,
      activeScopes,
      platform: resolvedPlatform,
      enabled,
      setActiveScopes,
      enableScope,
      disableScope,
      toggleScope,
      getCommandItems,
      register,
    }),
    [
      hotkeys,
      activeScopes,
      resolvedPlatform,
      enabled,
      setActiveScopes,
      enableScope,
      disableScope,
      toggleScope,
      getCommandItems,
      register,
    ],
  );

  return (
    <HotkeyRegistryContext.Provider value={contextValue}>
      {children}
    </HotkeyRegistryContext.Provider>
  );
}

/**
 * Returns the active `HotkeyRegistryContextValue` if rendered inside `<HotkeyProvider>`,
 * or `null` when used standalone.
 */
export function useOptionalHotkeyRegistry(): HotkeyRegistryContextValue | null {
  return React.useContext(HotkeyRegistryContext);
}

/**
 * Reads the live hotkey registry, scope controls, platform, and `getCommandItems()` helper.
 * Must be called inside `<HotkeyProvider>`.
 */
export function useHotkeyRegistry(): HotkeyRegistryContextValue {
  const ctx = React.useContext(HotkeyRegistryContext);
  if (!ctx) {
    throw new Error(
      "useHotkeyRegistry must be used within a <HotkeyProvider>.",
    );
  }
  return ctx;
}

/**
 * Resolves the effective OS platform from an explicit override, `<HotkeyProvider>`,
 * or `detectPlatform()`.
 */
export function usePlatform(override?: Platform): Platform {
  const registry = useOptionalHotkeyRegistry();
  return React.useMemo(
    () => override ?? registry?.platform ?? detectPlatform(),
    [override, registry?.platform],
  );
}

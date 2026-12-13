import * as React from "react";

import { toCommandItems } from "../core/command-palette";
import {
  createSequenceTracker,
  isScopeActive,
  matchesHotkeyEvent,
} from "../core/matcher";
import type { SequenceCandidate, SequenceTracker } from "../core/matcher";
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
  serializeScopeSet,
  useIsomorphicLayoutEffect,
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
  publicEntry: RegisteredHotkey;
}

export interface HotkeyProviderDefaults {
  readonly preventDefault: boolean;
  readonly stopPropagation: boolean;
  readonly enableOnFormTags: boolean | readonly FormTagName[];
  readonly enableOnContentEditable: boolean;
  readonly allowRepeat: boolean;
  readonly sequenceTimeoutMs: number;
}

export interface HotkeyProviderInternalValue {
  readonly defaults: HotkeyProviderDefaults;
  registerEntry: (
    input: HotkeyRegistrationInput,
  ) => { registrationId: string; unregister: () => void };
  registerBatch: (inputs: readonly HotkeyRegistrationInput[]) => () => void;
  updateEntryMeta: (
    registrationId: string,
    meta: Readonly<Record<string, unknown>> | undefined,
  ) => void;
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

const HotkeyProviderInternalContext =
  React.createContext<HotkeyProviderInternalValue | null>(null);

const subscribeNoop = () => () => {};
const getServerPlatform = (): Platform => "linux";
const getClientPlatform = (): Platform => detectPlatform();

function useDetectedPlatform(): Platform {
  return React.useSyncExternalStore(
    subscribeNoop,
    getClientPlatform,
    getServerPlatform,
  );
}

function buildPublicEntry(
  entry: Omit<InternalRegistryEntry, "publicEntry">,
  isProviderEnabled: () => boolean,
): RegisteredHotkey {
  const invokeHandler: HotkeyHandler | undefined =
    entry.handlerRef || entry.handler
      ? (event) => {
          if (!isProviderEnabled()) {
            return;
          }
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
  const activeScopesKey = serializeScopeSet(activeScopes);
  const detectedPlatform = useDetectedPlatform();
  const resolvedPlatform: Platform = platformProp ?? detectedPlatform;

  // Keep latest committed config values in a ref via layout effect so DOM listeners
  // never observe uncommitted concurrent React renders.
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
  useIsomorphicLayoutEffect(() => {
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
  });

  const isProviderEnabled = React.useCallback(
    () => configRef.current.enabled,
    [],
  );

  const syncSnapshot = React.useCallback(() => {
    const snapshot = Array.from(
      entriesRef.current.values(),
      (entry) => entry.publicEntry,
    );
    setHotkeys(snapshot);
  }, []);

  const createInternalEntry = React.useCallback(
    (input: HotkeyRegistrationInput): InternalRegistryEntry => {
      registrationCounter += 1;
      const registrationId = `hk_${registrationCounter}`;
      const keys = normalizeKeysList(input.keys);
      const primaryKey = keys[0] ?? "";
      const parsedCombos = parseHotkeyCombos(keys);

      const base: Omit<InternalRegistryEntry, "publicEntry"> = {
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

      return {
        ...base,
        publicEntry: buildPublicEntry(base, isProviderEnabled),
      };
    },
    [isProviderEnabled],
  );

  const registerEntry = React.useCallback(
    (
      input: HotkeyRegistrationInput,
    ): { registrationId: string; unregister: () => void } => {
      const entry = createInternalEntry(input);
      entriesRef.current.set(entry.registrationId, entry);
      syncSnapshot();

      return {
        registrationId: entry.registrationId,
        unregister: () => {
          if (entriesRef.current.delete(entry.registrationId)) {
            syncSnapshot();
          }
        },
      };
    },
    [createInternalEntry, syncSnapshot],
  );

  const register = React.useCallback(
    (input: HotkeyRegistrationInput): (() => void) => {
      return registerEntry(input).unregister;
    },
    [registerEntry],
  );

  const registerBatch = React.useCallback(
    (inputs: readonly HotkeyRegistrationInput[]): (() => void) => {
      if (inputs.length === 0) {
        return () => {};
      }
      const registrationIds: string[] = [];
      for (const input of inputs) {
        const entry = createInternalEntry(input);
        entriesRef.current.set(entry.registrationId, entry);
        registrationIds.push(entry.registrationId);
      }
      syncSnapshot();

      return () => {
        let removed = false;
        for (const registrationId of registrationIds) {
          if (entriesRef.current.delete(registrationId)) {
            removed = true;
          }
        }
        if (removed) {
          syncSnapshot();
        }
      };
    },
    [createInternalEntry, syncSnapshot],
  );

  const updateEntryMeta = React.useCallback(
    (
      registrationId: string,
      meta: Readonly<Record<string, unknown>> | undefined,
    ) => {
      const entry = entriesRef.current.get(registrationId);
      if (!entry) {
        return;
      }
      entry.meta = meta;
      entry.publicEntry = buildPublicEntry(entry, isProviderEnabled);
      syncSnapshot();
    },
    [isProviderEnabled, syncSnapshot],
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

  const listenerStateRef = React.useRef<{
    target: EventTarget | null;
    timeoutMs: number;
    tracker: SequenceTracker | null;
    cleanup: (() => void) | null;
  }>({
    target: null,
    timeoutMs: sequenceTimeoutMs,
    tracker: null,
    cleanup: null,
  });

  // Reconcile the resolved DOM listener target after every commit so ref-based
  // targets follow conditional mounts, replacements, and removals.
  React.useEffect(() => {
    const nextTarget = resolveListenerTarget(target);
    const state = listenerStateRef.current;

    if (state.target === nextTarget && state.timeoutMs === sequenceTimeoutMs) {
      return;
    }

    state.cleanup?.();
    state.cleanup = null;
    state.tracker = null;
    state.target = nextTarget;
    state.timeoutMs = sequenceTimeoutMs;

    if (!nextTarget) {
      return;
    }

    const tracker = createSequenceTracker({ timeoutMs: sequenceTimeoutMs });
    state.tracker = tracker;

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const cfg = configRef.current;
      if (!cfg.enabled) {
        tracker.reset();
        return;
      }

      // Snapshot entries before matching so handlers that register/unregister
      // shortcuts cannot execute for the current event or break iteration.
      const entriesSnapshot = Array.from(entriesRef.current.values());
      const sequenceCandidates: SequenceCandidate<InternalRegistryEntry>[] = [];
      const singleMatches: InternalRegistryEntry[] = [];

      for (const entry of entriesSnapshot) {
        if (
          entry.skipProviderListener ||
          !entry.enabled ||
          entry.disabled ||
          !(entry.handlerRef?.current ?? entry.handler) ||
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

        let matchedSingle = false;
        for (let i = 0; i < entry.parsedCombos.length; i++) {
          const combo = entry.parsedCombos[i]!;
          if (combo.steps.length > 1) {
            sequenceCandidates.push({
              key: `${entry.registrationId}:${i}`,
              combo,
              payload: entry,
              options: matchOpts,
            });
          } else if (
            !matchedSingle &&
            matchesHotkeyEvent(event, combo, matchOpts)
          ) {
            matchedSingle = true;
            singleMatches.push(entry);
          }
        }
      }

      const sequenceMatches =
        sequenceCandidates.length > 0 || tracker.pendingCount > 0
          ? tracker.feed(event, sequenceCandidates, cfg.platform)
          : [];

      const triggered = new Set<string>();
      const fireEntry = (entry: InternalRegistryEntry) => {
        if (triggered.has(entry.registrationId)) {
          return;
        }
        if (
          !configRef.current.enabled ||
          !entriesRef.current.has(entry.registrationId)
        ) {
          return;
        }
        const fn = entry.handlerRef?.current ?? entry.handler;
        if (!fn) {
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

        fn(event);
      };

      for (const entry of singleMatches) {
        fireEntry(entry);
      }
      for (const entry of sequenceMatches) {
        fireEntry(entry);
      }
    };

    nextTarget.addEventListener("keydown", handleKeyDown);
    state.cleanup = () => {
      nextTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
  });

  // Unmount cleanup for the provider listener
  React.useEffect(() => {
    return () => {
      const state = listenerStateRef.current;
      state.cleanup?.();
      state.cleanup = null;
      state.tracker = null;
      state.target = null;
    };
  }, []);

  // Reset pending sequence progress when provider enabled state or effective active scopes change
  React.useEffect(() => {
    listenerStateRef.current.tracker?.reset();
  }, [enabled, activeScopesKey]);

  const getCommandItems = React.useCallback(
    (options?: ToCommandItemsOptions): CommandItem[] => {
      const effectiveEntries = enabled
        ? hotkeys
        : hotkeys.map((entry) => ({ ...entry, enabled: false }));
      const userOnAfterSelect = options?.onAfterSelect;
      const items = toCommandItems(effectiveEntries, undefined, {
        platform: resolvedPlatform,
        scopes: activeScopes,
        ...options,
        onAfterSelect: userOnAfterSelect
          ? (item) => {
              if (!configRef.current.enabled) {
                return;
              }
              userOnAfterSelect(item);
            }
          : undefined,
      });

      return items.map((item) => {
        const originalOnSelect = item.onSelect;
        (item as { onSelect: () => void }).onSelect = () => {
          if (!configRef.current.enabled) {
            return;
          }
          originalOnSelect();
        };
        return item;
      });
    },
    [hotkeys, resolvedPlatform, activeScopes, enabled],
  );

  const defaults = React.useMemo<HotkeyProviderDefaults>(
    () => ({
      preventDefault: defaultPreventDefault,
      stopPropagation: defaultStopPropagation,
      enableOnFormTags: defaultEnableOnFormTags,
      enableOnContentEditable: defaultEnableOnContentEditable,
      allowRepeat: defaultAllowRepeat,
      sequenceTimeoutMs,
    }),
    [
      defaultPreventDefault,
      defaultStopPropagation,
      defaultEnableOnFormTags,
      defaultEnableOnContentEditable,
      defaultAllowRepeat,
      sequenceTimeoutMs,
    ],
  );

  const internalValue = React.useMemo<HotkeyProviderInternalValue>(
    () => ({
      defaults,
      registerEntry,
      registerBatch,
      updateEntryMeta,
    }),
    [defaults, registerEntry, registerBatch, updateEntryMeta],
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
    <HotkeyProviderInternalContext.Provider value={internalValue}>
      <HotkeyRegistryContext.Provider value={contextValue}>
        {children}
      </HotkeyRegistryContext.Provider>
    </HotkeyProviderInternalContext.Provider>
  );
}

/**
 * Internal hook for `useHotkey` / `useRegisteredHotkeys` to access provider defaults
 * and batched registry operations.
 */
export function useHotkeyProviderInternal(): HotkeyProviderInternalValue | null {
  return React.useContext(HotkeyProviderInternalContext);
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
 * or SSR-safe browser platform detection.
 */
export function usePlatform(override?: Platform): Platform {
  const registry = useOptionalHotkeyRegistry();
  const detectedPlatform = useDetectedPlatform();
  return override ?? registry?.platform ?? detectedPlatform;
}

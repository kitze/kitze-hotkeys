import * as React from "react";

import {
  createSequenceTracker,
  isScopeActive,
  matchesHotkeyEvent,
} from "../core/matcher";
import type { SequenceCandidate, SequenceTracker } from "../core/matcher";
import { parseHotkeyCombos } from "../core/parser";
import { detectPlatform } from "../core/platform";
import { resolveHotkeyList } from "../core/schema";
import type {
  FormTagName,
  HotkeyBehaviorOptions,
  HotkeyComboInput,
  HotkeyDefinition,
  HotkeyHandler,
  HotkeyHandlers,
  HotkeySchemaLike,
  Platform,
} from "../core/types";
import {
  useHotkeyProviderInternal,
  useOptionalHotkeyRegistry,
  type HotkeyProviderDefaults,
  type HotkeyRegistrationInput,
} from "./context";
import {
  areFormTagsEqual,
  areHotkeyDefinitionsEqual,
  areMetaEqual,
  areStringArraysEqual,
  normalizeKeysList,
  resolveListenerTarget,
  serializeScopeSet,
  useCommittedRef,
  useSemanticEffect,
  type HotkeyEventTarget,
} from "./utils";

function resolveBehaviorOptions(
  hookOpts: HotkeyBehaviorOptions,
  defOpts: HotkeyBehaviorOptions | undefined,
  providerDefaults: HotkeyProviderDefaults | undefined,
) {
  return {
    preventDefault:
      hookOpts.preventDefault ??
      defOpts?.preventDefault ??
      providerDefaults?.preventDefault ??
      true,
    stopPropagation:
      hookOpts.stopPropagation ??
      defOpts?.stopPropagation ??
      providerDefaults?.stopPropagation ??
      false,
    enableOnFormTags:
      hookOpts.enableOnFormTags ??
      defOpts?.enableOnFormTags ??
      providerDefaults?.enableOnFormTags ??
      false,
    enableOnContentEditable:
      hookOpts.enableOnContentEditable ??
      defOpts?.enableOnContentEditable ??
      providerDefaults?.enableOnContentEditable ??
      false,
    allowRepeat:
      hookOpts.allowRepeat ??
      defOpts?.allowRepeat ??
      providerDefaults?.allowRepeat ??
      false,
  };
}

export interface UseHotkeyOptions extends HotkeyBehaviorOptions {
  /** Logical identifier (shown in registry & command palette). */
  id?: string;
  /** Human-readable label (shown in cheatsheet & command palette). */
  label?: string;
  /** Optional description for cheatsheet & command palette. */
  description?: string;
  /** Grouping category (default `"General"`). */
  category?: string;
  /** Extra search terms for cheatsheet & command palette. */
  keywords?: readonly string[];
  /** Scopes in which this hotkey is active. */
  scopes?: readonly string[];
  /** Enable/disable this binding dynamically. @default true */
  enabled?: boolean;
  /** Include in command palette adapter. @default true */
  showInCommandPalette?: boolean;
  /** Include in cheatsheet component. @default true */
  showInCheatsheet?: boolean;
  /** Optional arbitrary metadata. */
  meta?: Readonly<Record<string, unknown>>;
  /** Platform override when used standalone (outside `<HotkeyProvider>`). */
  platform?: Platform;
  /** Timeout between chord steps in standalone or custom-target mode. Defaults to provider `sequenceTimeoutMs` or `1000`. */
  sequenceTimeoutMs?: number;
  /** Custom DOM target (e.g. a ref to a specific container element). */
  target?: HotkeyEventTarget;
}

interface UseHotkeyRegistrationDeps {
  register: ((input: HotkeyRegistrationInput) => () => void) | undefined;
  registerEntry:
    | ((input: HotkeyRegistrationInput) => {
        registrationId: string;
        unregister: () => void;
      })
    | undefined;
  id: string | undefined;
  keysList: readonly string[];
  label: string | undefined;
  description: string | undefined;
  category: string | undefined;
  keywords: readonly string[] | undefined;
  scopes: readonly string[] | undefined;
  enabled: boolean;
  preventDefault: boolean | undefined;
  stopPropagation: boolean | undefined;
  enableOnFormTags: boolean | readonly FormTagName[] | undefined;
  enableOnContentEditable: boolean | undefined;
  allowRepeat: boolean | undefined;
  showInCommandPalette: boolean | undefined;
  showInCheatsheet: boolean | undefined;
  hasCustomTarget: boolean;
}

function areUseHotkeyRegistrationDepsEqual(
  prev: UseHotkeyRegistrationDeps,
  next: UseHotkeyRegistrationDeps,
): boolean {
  return (
    prev.register === next.register &&
    prev.registerEntry === next.registerEntry &&
    prev.id === next.id &&
    prev.label === next.label &&
    prev.description === next.description &&
    prev.category === next.category &&
    prev.enabled === next.enabled &&
    prev.preventDefault === next.preventDefault &&
    prev.stopPropagation === next.stopPropagation &&
    prev.enableOnContentEditable === next.enableOnContentEditable &&
    prev.allowRepeat === next.allowRepeat &&
    prev.showInCommandPalette === next.showInCommandPalette &&
    prev.showInCheatsheet === next.showInCheatsheet &&
    prev.hasCustomTarget === next.hasCustomTarget &&
    areStringArraysEqual(prev.keysList, next.keysList) &&
    areStringArraysEqual(prev.keywords, next.keywords) &&
    areStringArraysEqual(prev.scopes, next.scopes) &&
    areFormTagsEqual(prev.enableOnFormTags, next.enableOnFormTags)
  );
}

interface UseHotkeyLocalListenerDeps {
  keysList: readonly string[];
  scopes: readonly string[] | undefined;
  platformOverride: Platform | undefined;
  sequenceTimeoutMs: number;
  preventDefault: boolean | undefined;
  stopPropagation: boolean | undefined;
  enableOnFormTags: boolean | readonly FormTagName[] | undefined;
  enableOnContentEditable: boolean | undefined;
  allowRepeat: boolean | undefined;
}

function areUseHotkeyLocalListenerDepsEqual(
  prev: UseHotkeyLocalListenerDeps,
  next: UseHotkeyLocalListenerDeps,
): boolean {
  return (
    prev.platformOverride === next.platformOverride &&
    prev.sequenceTimeoutMs === next.sequenceTimeoutMs &&
    prev.preventDefault === next.preventDefault &&
    prev.stopPropagation === next.stopPropagation &&
    prev.enableOnContentEditable === next.enableOnContentEditable &&
    prev.allowRepeat === next.allowRepeat &&
    areStringArraysEqual(prev.keysList, next.keysList) &&
    areStringArraysEqual(prev.scopes, next.scopes) &&
    areFormTagsEqual(prev.enableOnFormTags, next.enableOnFormTags)
  );
}

/**
 * Registers a single keyboard shortcut (or alias list / chord sequence).
 *
 * - Inside `<HotkeyProvider>`: registers into the live registry (automatically visible in
 *   `<ShortcutsCheatsheet />` and `useHotkeyRegistry().getCommandItems()`), using the
 *   provider's shared listener (unless a custom `target` is passed).
 * - Outside `<HotkeyProvider>`: works standalone with its own native `keydown` listener.
 */
export function useHotkey(
  combo: HotkeyComboInput,
  handler: HotkeyHandler,
  options: UseHotkeyOptions = {},
): void {
  const registry = useOptionalHotkeyRegistry();
  const internalRegistry = useHotkeyProviderInternal();
  const register = registry?.register;
  const registerEntry = internalRegistry?.registerEntry;

  const registryRef = useCommittedRef(registry);
  const internalRegistryRef = useCommittedRef(internalRegistry);
  const handlerRef = useCommittedRef<HotkeyHandler | undefined>(handler);

  const {
    id,
    label,
    description,
    category,
    keywords,
    scopes,
    enabled = true,
    preventDefault,
    stopPropagation,
    enableOnFormTags,
    enableOnContentEditable,
    allowRepeat,
    showInCommandPalette,
    showInCheatsheet,
    meta,
    platform: platformOverride,
    sequenceTimeoutMs,
    target,
  } = options;

  const keysList = normalizeKeysList(combo);
  const hasCustomTarget = target !== undefined;
  const effectiveSequenceTimeoutMs =
    sequenceTimeoutMs ?? internalRegistry?.defaults.sequenceTimeoutMs ?? 1000;

  const activeRegistrationIdRef = React.useRef<string | null>(null);
  const committedMetaRef = React.useRef<
    Readonly<Record<string, unknown>> | undefined
  >(undefined);

  // Register in `<HotkeyProvider>` when available; registration identity is
  // decoupled from `meta` so inline metadata objects never cause update loops.
  useSemanticEffect(
    () => {
      if (!register) {
        return;
      }

      const registrationInput: HotkeyRegistrationInput = {
        id,
        keys: keysList,
        label,
        description,
        category,
        keywords,
        scopes,
        enabled,
        preventDefault,
        stopPropagation,
        enableOnFormTags,
        enableOnContentEditable,
        allowRepeat,
        showInCommandPalette,
        showInCheatsheet,
        meta,
        handlerRef,
        skipProviderListener: hasCustomTarget,
      };

      committedMetaRef.current = meta;

      if (registerEntry) {
        const { registrationId, unregister } = registerEntry(registrationInput);
        activeRegistrationIdRef.current = registrationId;
        return () => {
          activeRegistrationIdRef.current = null;
          unregister();
        };
      }

      return register(registrationInput);
    },
    {
      register,
      registerEntry,
      id,
      keysList,
      label,
      description,
      category,
      keywords,
      scopes,
      enabled,
      preventDefault,
      stopPropagation,
      enableOnFormTags,
      enableOnContentEditable,
      allowRepeat,
      showInCommandPalette,
      showInCheatsheet,
      hasCustomTarget,
    },
    areUseHotkeyRegistrationDepsEqual,
  );

  // Update metadata in-place only when its contents meaningfully change
  React.useEffect(() => {
    const registrationId = activeRegistrationIdRef.current;
    if (!registrationId || !internalRegistry) {
      return;
    }
    if (!areMetaEqual(committedMetaRef.current, meta)) {
      committedMetaRef.current = meta;
      internalRegistry.updateEntryMeta(registrationId, meta);
    }
  });

  // Attach a local listener if standalone (no provider) OR when a custom `target` is given
  const needsLocalListener = !register || hasCustomTarget;
  const activeScopesKey = serializeScopeSet(registry?.activeScopes);

  const localListenerStateRef = React.useRef<{
    target: EventTarget | null;
    deps: UseHotkeyLocalListenerDeps | null;
    tracker: SequenceTracker | null;
    cleanup: (() => void) | null;
  }>({
    target: null,
    deps: null,
    tracker: null,
    cleanup: null,
  });

  React.useEffect(() => {
    const nextTarget =
      needsLocalListener && enabled ? resolveListenerTarget(target) : null;
    const nextDeps: UseHotkeyLocalListenerDeps = {
      keysList,
      scopes,
      platformOverride,
      sequenceTimeoutMs: effectiveSequenceTimeoutMs,
      preventDefault,
      stopPropagation,
      enableOnFormTags,
      enableOnContentEditable,
      allowRepeat,
    };

    const state = localListenerStateRef.current;
    if (
      state.target === nextTarget &&
      state.deps !== null &&
      areUseHotkeyLocalListenerDepsEqual(state.deps, nextDeps)
    ) {
      return;
    }

    state.cleanup?.();
    state.cleanup = null;
    state.tracker = null;
    state.target = nextTarget;
    state.deps = nextTarget ? nextDeps : null;

    if (!nextTarget) {
      return;
    }

    const parsedCombos = parseHotkeyCombos(keysList);
    if (parsedCombos.length === 0) {
      return;
    }

    const tracker = createSequenceTracker({
      timeoutMs: effectiveSequenceTimeoutMs,
    });
    state.tracker = tracker;

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const currentRegistry = registryRef.current;

      if (currentRegistry) {
        if (!currentRegistry.enabled) {
          tracker.reset();
          return;
        }
        if (!isScopeActive(scopes, currentRegistry.activeScopes)) {
          tracker.reset();
          return;
        }
      }

      const resolvedPlatform =
        platformOverride ?? currentRegistry?.platform ?? detectPlatform();
      const behavior = resolveBehaviorOptions(
        {
          preventDefault,
          stopPropagation,
          enableOnFormTags,
          enableOnContentEditable,
          allowRepeat,
        },
        undefined,
        internalRegistryRef.current?.defaults,
      );

      const matchOpts = {
        platform: resolvedPlatform,
        enableOnFormTags: behavior.enableOnFormTags,
        enableOnContentEditable: behavior.enableOnContentEditable,
        allowRepeat: behavior.allowRepeat,
      };

      const sequenceCandidates: SequenceCandidate<true>[] = [];
      let matchedSingle = false;

      for (let i = 0; i < parsedCombos.length; i++) {
        const parsed = parsedCombos[i]!;
        if (parsed.steps.length > 1) {
          sequenceCandidates.push({
            key: `local:${i}`,
            combo: parsed,
            payload: true,
            options: matchOpts,
          });
        } else if (!matchedSingle && matchesHotkeyEvent(event, parsed, matchOpts)) {
          matchedSingle = true;
        }
      }

      const matchedSequences =
        sequenceCandidates.length > 0 || tracker.pendingCount > 0
          ? tracker.feed(event, sequenceCandidates, resolvedPlatform)
          : [];

      if (matchedSingle || matchedSequences.length > 0) {
        if (behavior.preventDefault) {
          event.preventDefault();
        }
        if (behavior.stopPropagation) {
          event.stopPropagation();
        }
        handlerRef.current?.(event);
      }
    };

    nextTarget.addEventListener("keydown", handleKeyDown);
    state.cleanup = () => {
      nextTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
  });

  // Unmount cleanup for local listener
  React.useEffect(() => {
    return () => {
      const state = localListenerStateRef.current;
      state.cleanup?.();
      state.cleanup = null;
      state.tracker = null;
      state.target = null;
      state.deps = null;
    };
  }, []);

  // Reset pending sequence progress when enabled state or provider scopes change
  React.useEffect(() => {
    localListenerStateRef.current.tracker?.reset();
  }, [enabled, registry?.enabled, activeScopesKey]);
}

export interface UseRegisteredHotkeysOptions extends HotkeyBehaviorOptions {
  /** Enable/disable all hotkeys in this registration batch. @default true */
  enabled?: boolean;
  /** Override scopes for all hotkeys in this batch. */
  scopes?: readonly string[];
  /**
   * Register schema entries even when no handler is provided for their ID
   * (useful if you want them displayed in `<ShortcutsCheatsheet />`).
   * @default false
   */
  registerUnbound?: boolean;
  /** Platform override when used standalone (outside `<HotkeyProvider>`). */
  platform?: Platform;
  /** Sequence timeout in ms for standalone or custom-target mode. Defaults to provider `sequenceTimeoutMs` or `1000`. */
  sequenceTimeoutMs?: number;
  /** Custom event target (e.g. a ref to a panel element). */
  target?: HotkeyEventTarget;
}

interface UseRegisteredHotkeysRegistrationDeps {
  register: ((input: HotkeyRegistrationInput) => () => void) | undefined;
  registerBatch:
    | ((inputs: readonly HotkeyRegistrationInput[]) => () => void)
    | undefined;
  definitions: readonly HotkeyDefinition[];
  boundIds: readonly string[];
  enabled: boolean;
  registerUnbound: boolean;
  scopesOverride: readonly string[] | undefined;
  preventDefaultOverride: boolean | undefined;
  stopPropagationOverride: boolean | undefined;
  formTagsOverride: boolean | readonly FormTagName[] | undefined;
  contentEditableOverride: boolean | undefined;
  allowRepeatOverride: boolean | undefined;
  hasCustomTarget: boolean;
}

function areRegisteredRegistrationDepsEqual(
  prev: UseRegisteredHotkeysRegistrationDeps,
  next: UseRegisteredHotkeysRegistrationDeps,
): boolean {
  return (
    prev.register === next.register &&
    prev.registerBatch === next.registerBatch &&
    prev.enabled === next.enabled &&
    prev.registerUnbound === next.registerUnbound &&
    prev.preventDefaultOverride === next.preventDefaultOverride &&
    prev.stopPropagationOverride === next.stopPropagationOverride &&
    prev.contentEditableOverride === next.contentEditableOverride &&
    prev.allowRepeatOverride === next.allowRepeatOverride &&
    prev.hasCustomTarget === next.hasCustomTarget &&
    areStringArraysEqual(prev.boundIds, next.boundIds) &&
    areStringArraysEqual(prev.scopesOverride, next.scopesOverride) &&
    areFormTagsEqual(prev.formTagsOverride, next.formTagsOverride) &&
    areHotkeyDefinitionsEqual(prev.definitions, next.definitions)
  );
}

interface UseRegisteredHotkeysLocalDeps {
  definitions: readonly HotkeyDefinition[];
  boundIds: readonly string[];
  scopesOverride: readonly string[] | undefined;
  preventDefaultOverride: boolean | undefined;
  stopPropagationOverride: boolean | undefined;
  formTagsOverride: boolean | readonly FormTagName[] | undefined;
  contentEditableOverride: boolean | undefined;
  allowRepeatOverride: boolean | undefined;
  platformOverride: Platform | undefined;
  sequenceTimeoutMs: number;
}

function areRegisteredLocalDepsEqual(
  prev: UseRegisteredHotkeysLocalDeps,
  next: UseRegisteredHotkeysLocalDeps,
): boolean {
  return (
    prev.preventDefaultOverride === next.preventDefaultOverride &&
    prev.stopPropagationOverride === next.stopPropagationOverride &&
    prev.contentEditableOverride === next.contentEditableOverride &&
    prev.allowRepeatOverride === next.allowRepeatOverride &&
    prev.platformOverride === next.platformOverride &&
    prev.sequenceTimeoutMs === next.sequenceTimeoutMs &&
    areStringArraysEqual(prev.boundIds, next.boundIds) &&
    areStringArraysEqual(prev.scopesOverride, next.scopesOverride) &&
    areFormTagsEqual(prev.formTagsOverride, next.formTagsOverride) &&
    areHotkeyDefinitionsEqual(prev.definitions, next.definitions)
  );
}

/**
 * Registers multiple strongly-typed hotkeys defined via `defineHotkeys(...)` (or an array
 * of `HotkeyDefinition`s) with a typed `handlers` map.
 *
 * Handlers are stored in a ref internally so inline callbacks never cause teardown/re-registration.
 */
export function useRegisteredHotkeys<TSchema extends HotkeySchemaLike>(
  schema: TSchema,
  handlers: HotkeyHandlers<TSchema>,
  options?: UseRegisteredHotkeysOptions,
): void;
export function useRegisteredHotkeys<TId extends string = string>(
  definitions: readonly HotkeyDefinition<TId>[],
  handlers: Partial<Record<TId, HotkeyHandler>>,
  options?: UseRegisteredHotkeysOptions,
): void;
export function useRegisteredHotkeys(
  schemaOrDefs: HotkeySchemaLike | readonly HotkeyDefinition[],
  handlers: Partial<Record<string, HotkeyHandler>>,
  options: UseRegisteredHotkeysOptions = {},
): void {
  const registry = useOptionalHotkeyRegistry();
  const internalRegistry = useHotkeyProviderInternal();
  const register = registry?.register;
  const registerBatch = internalRegistry?.registerBatch;

  const registryRef = useCommittedRef(registry);
  const internalRegistryRef = useCommittedRef(internalRegistry);
  const handlersRef = useCommittedRef(handlers);

  const {
    enabled = true,
    scopes: scopesOverride,
    preventDefault: preventDefaultOverride,
    stopPropagation: stopPropagationOverride,
    enableOnFormTags: formTagsOverride,
    enableOnContentEditable: contentEditableOverride,
    allowRepeat: allowRepeatOverride,
    registerUnbound = false,
    platform: platformOverride,
    sequenceTimeoutMs,
    target,
  } = options;

  const definitions = resolveHotkeyList(schemaOrDefs);

  const boundIds = Object.keys(handlers)
    .filter((id) => typeof handlers[id] === "function")
    .sort();
  const hasCustomTarget = target !== undefined;
  const effectiveSequenceTimeoutMs =
    sequenceTimeoutMs ?? internalRegistry?.defaults.sequenceTimeoutMs ?? 1000;

  // Provider-backed batched registration with full semantic definition comparison
  useSemanticEffect(
    () => {
      if (!register) {
        return;
      }

      const boundSet = new Set(boundIds);
      const inputs: HotkeyRegistrationInput[] = [];

      for (const def of definitions) {
        const hasHandler = boundSet.has(def.id);
        if (!hasHandler && !registerUnbound) {
          continue;
        }

        inputs.push({
          id: def.id,
          keys: def.keys,
          label: def.label,
          description: def.description,
          category: def.category,
          keywords: def.keywords,
          scopes: scopesOverride ?? def.scopes,
          enabled: enabled && !def.disabled,
          disabled: def.disabled,
          preventDefault: preventDefaultOverride ?? def.preventDefault,
          stopPropagation: stopPropagationOverride ?? def.stopPropagation,
          enableOnFormTags: formTagsOverride ?? def.enableOnFormTags,
          enableOnContentEditable:
            contentEditableOverride ?? def.enableOnContentEditable,
          allowRepeat: allowRepeatOverride ?? def.allowRepeat,
          showInCommandPalette: def.showInCommandPalette,
          showInCheatsheet: def.showInCheatsheet,
          meta: def.meta,
          handler: hasHandler
            ? (event) => {
                handlersRef.current[def.id]?.(event);
              }
            : undefined,
          skipProviderListener: hasCustomTarget || !hasHandler,
        });
      }

      if (inputs.length === 0) {
        return;
      }

      if (registerBatch) {
        return registerBatch(inputs);
      }

      const unregisters = inputs.map((input) => register(input));
      return () => {
        for (const unregister of unregisters) {
          unregister();
        }
      };
    },
    {
      register,
      registerBatch,
      definitions,
      boundIds,
      enabled,
      registerUnbound,
      scopesOverride,
      preventDefaultOverride,
      stopPropagationOverride,
      formTagsOverride,
      contentEditableOverride,
      allowRepeatOverride,
      hasCustomTarget,
    },
    areRegisteredRegistrationDepsEqual,
  );

  // Standalone (no provider) or custom target listener
  const needsLocalListener = !register || hasCustomTarget;
  const activeScopesKey = serializeScopeSet(registry?.activeScopes);

  const localListenerStateRef = React.useRef<{
    target: EventTarget | null;
    deps: UseRegisteredHotkeysLocalDeps | null;
    tracker: SequenceTracker | null;
    cleanup: (() => void) | null;
  }>({
    target: null,
    deps: null,
    tracker: null,
    cleanup: null,
  });

  React.useEffect(() => {
    const nextTarget =
      needsLocalListener && enabled ? resolveListenerTarget(target) : null;
    const nextDeps: UseRegisteredHotkeysLocalDeps = {
      definitions,
      boundIds,
      scopesOverride,
      preventDefaultOverride,
      stopPropagationOverride,
      formTagsOverride,
      contentEditableOverride,
      allowRepeatOverride,
      platformOverride,
      sequenceTimeoutMs: effectiveSequenceTimeoutMs,
    };

    const state = localListenerStateRef.current;
    if (
      state.target === nextTarget &&
      state.deps !== null &&
      areRegisteredLocalDepsEqual(state.deps, nextDeps)
    ) {
      return;
    }

    state.cleanup?.();
    state.cleanup = null;
    state.tracker = null;
    state.target = nextTarget;
    state.deps = nextTarget ? nextDeps : null;

    if (!nextTarget) {
      return;
    }

    const boundSet = new Set(boundIds);
    const activeItems = definitions
      .filter((def) => !def.disabled && boundSet.has(def.id))
      .map((def) => ({
        def,
        parsedCombos: parseHotkeyCombos(def.keys),
      }));

    if (activeItems.length === 0) {
      return;
    }

    const tracker = createSequenceTracker({
      timeoutMs: effectiveSequenceTimeoutMs,
    });
    state.tracker = tracker;

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const currentRegistry = registryRef.current;

      if (currentRegistry && !currentRegistry.enabled) {
        tracker.reset();
        return;
      }

      const resolvedPlatform =
        platformOverride ?? currentRegistry?.platform ?? detectPlatform();
      const providerDefaults = internalRegistryRef.current?.defaults;

      const sequenceCandidates: SequenceCandidate<HotkeyDefinition>[] = [];
      const singleMatches: HotkeyDefinition[] = [];

      for (const { def, parsedCombos } of activeItems) {
        const effectiveScopes = scopesOverride ?? def.scopes;
        if (
          currentRegistry &&
          !isScopeActive(effectiveScopes, currentRegistry.activeScopes)
        ) {
          continue;
        }

        const behavior = resolveBehaviorOptions(
          {
            preventDefault: preventDefaultOverride,
            stopPropagation: stopPropagationOverride,
            enableOnFormTags: formTagsOverride,
            enableOnContentEditable: contentEditableOverride,
            allowRepeat: allowRepeatOverride,
          },
          def,
          providerDefaults,
        );

        const matchOpts = {
          platform: resolvedPlatform,
          enableOnFormTags: behavior.enableOnFormTags,
          enableOnContentEditable: behavior.enableOnContentEditable,
          allowRepeat: behavior.allowRepeat,
        };

        let matchedSingle = false;
        for (let i = 0; i < parsedCombos.length; i++) {
          const combo = parsedCombos[i]!;
          if (combo.steps.length > 1) {
            sequenceCandidates.push({
              key: `${def.id}:${i}`,
              combo,
              payload: def,
              options: matchOpts,
            });
          } else if (
            !matchedSingle &&
            matchesHotkeyEvent(event, combo, matchOpts)
          ) {
            matchedSingle = true;
            singleMatches.push(def);
          }
        }
      }

      const sequenceMatches =
        sequenceCandidates.length > 0 || tracker.pendingCount > 0
          ? tracker.feed(event, sequenceCandidates, resolvedPlatform)
          : [];

      const triggered = new Set<string>();
      const fireDef = (def: HotkeyDefinition) => {
        if (triggered.has(def.id)) {
          return;
        }
        const fn = handlersRef.current[def.id];
        if (!fn) {
          return;
        }
        triggered.add(def.id);

        const behavior = resolveBehaviorOptions(
          {
            preventDefault: preventDefaultOverride,
            stopPropagation: stopPropagationOverride,
            enableOnFormTags: formTagsOverride,
            enableOnContentEditable: contentEditableOverride,
            allowRepeat: allowRepeatOverride,
          },
          def,
          providerDefaults,
        );

        if (behavior.preventDefault) {
          event.preventDefault();
        }
        if (behavior.stopPropagation) {
          event.stopPropagation();
        }
        fn(event);
      };

      for (const def of singleMatches) {
        fireDef(def);
      }
      for (const def of sequenceMatches) {
        fireDef(def);
      }
    };

    nextTarget.addEventListener("keydown", handleKeyDown);
    state.cleanup = () => {
      nextTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
  });

  // Unmount cleanup for local listener
  React.useEffect(() => {
    return () => {
      const state = localListenerStateRef.current;
      state.cleanup?.();
      state.cleanup = null;
      state.tracker = null;
      state.target = null;
      state.deps = null;
    };
  }, []);

  // Reset pending sequence progress when enabled state or provider scopes change
  React.useEffect(() => {
    localListenerStateRef.current.tracker?.reset();
  }, [enabled, registry?.enabled, activeScopesKey]);
}

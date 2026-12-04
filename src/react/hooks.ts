import * as React from "react";

import {
  createSequenceTracker,
  isScopeActive,
  matchesHotkeyEvent,
} from "../core/matcher";
import type { SequenceCandidate } from "../core/matcher";
import { parseHotkeyCombos } from "../core/parser";
import { detectPlatform } from "../core/platform";
import { resolveHotkeyList } from "../core/schema";
import type {
  HotkeyBehaviorOptions,
  HotkeyComboInput,
  HotkeyDefinition,
  HotkeyHandler,
  HotkeyHandlers,
  HotkeySchemaLike,
  Platform,
} from "../core/types";
import { useOptionalHotkeyRegistry } from "./context";
import {
  normalizeKeysList,
  resolveListenerTarget,
  serializeStringArray,
  type HotkeyEventTarget,
} from "./utils";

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
  /** Timeout between chord steps in standalone mode. @default 1000 */
  sequenceTimeoutMs?: number;
  /** Custom DOM target (e.g. a ref to a specific container element). */
  target?: HotkeyEventTarget;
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
  const register = registry?.register;
  const registryRef = React.useRef(registry);
  registryRef.current = registry;

  const handlerRef = React.useRef<HotkeyHandler | undefined>(handler);
  handlerRef.current = handler;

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
    sequenceTimeoutMs = 1000,
    target,
  } = options;

  const keysList = normalizeKeysList(combo);
  const keysKey = serializeStringArray(keysList);
  const scopesKey = serializeStringArray(scopes);
  const keywordsKey = serializeStringArray(keywords);
  const formTagsKey = Array.isArray(enableOnFormTags)
    ? serializeStringArray(enableOnFormTags)
    : String(enableOnFormTags);

  const hasCustomTarget = target !== undefined;

  // Register in `<HotkeyProvider>` when available (depend on stable `register`, never `registry`)
  React.useEffect(() => {
    if (!register) {
      return;
    }

    return register({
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
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    register,
    id,
    keysKey,
    label,
    description,
    category,
    keywordsKey,
    scopesKey,
    enabled,
    preventDefault,
    stopPropagation,
    formTagsKey,
    enableOnContentEditable,
    allowRepeat,
    showInCommandPalette,
    showInCheatsheet,
    meta,
    hasCustomTarget,
  ]);

  // Attach a local listener if standalone (no provider) OR when a custom `target` is given
  const needsLocalListener = !register || hasCustomTarget;

  React.useEffect(() => {
    if (!needsLocalListener || !enabled) {
      return;
    }

    const listenerTarget = resolveListenerTarget(target);
    if (!listenerTarget) {
      return;
    }

    const parsedCombos = parseHotkeyCombos(keysList);
    if (parsedCombos.length === 0) {
      return;
    }

    const tracker = createSequenceTracker({ timeoutMs: sequenceTimeoutMs });

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const currentRegistry = registryRef.current;

      if (currentRegistry) {
        if (!currentRegistry.enabled) return;
        if (!isScopeActive(scopes, currentRegistry.activeScopes)) return;
      }

      const resolvedPlatform =
        platformOverride ?? currentRegistry?.platform ?? detectPlatform();

      const matchOpts = {
        platform: resolvedPlatform,
        enableOnFormTags: enableOnFormTags ?? false,
        enableOnContentEditable: enableOnContentEditable ?? false,
        allowRepeat: allowRepeat ?? false,
      };

      const fire = () => {
        if (preventDefault ?? true) {
          event.preventDefault();
        }
        if (stopPropagation ?? false) {
          event.stopPropagation();
        }
        handlerRef.current?.(event);
      };

      const sequenceCandidates: SequenceCandidate<true>[] = [];

      for (let i = 0; i < parsedCombos.length; i++) {
        const parsed = parsedCombos[i]!;
        if (parsed.steps.length > 1) {
          sequenceCandidates.push({
            key: `local:${i}`,
            combo: parsed,
            payload: true,
            options: matchOpts,
          });
        } else if (matchesHotkeyEvent(event, parsed, matchOpts)) {
          fire();
          return;
        }
      }

      if (sequenceCandidates.length > 0) {
        const matched = tracker.feed(event, sequenceCandidates, resolvedPlatform);
        if (matched.length > 0) {
          fire();
        }
      }
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    return () => {
      listenerTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    needsLocalListener,
    enabled,
    target,
    keysKey,
    scopesKey,
    platformOverride,
    sequenceTimeoutMs,
    preventDefault,
    stopPropagation,
    formTagsKey,
    enableOnContentEditable,
    allowRepeat,
  ]);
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
  /** Sequence timeout in ms for standalone mode. @default 1000 */
  sequenceTimeoutMs?: number;
  /** Custom event target (e.g. a ref to a panel element). */
  target?: HotkeyEventTarget;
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
  const register = registry?.register;
  const registryRef = React.useRef(registry);
  registryRef.current = registry;

  const handlersRef = React.useRef(handlers);
  handlersRef.current = handlers;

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
    sequenceTimeoutMs = 1000,
    target,
  } = options;

  const definitions = resolveHotkeyList(schemaOrDefs);

  const boundIds = Object.keys(handlers)
    .filter((id) => typeof handlers[id] === "function")
    .sort();
  const boundIdsKey = serializeStringArray(boundIds);
  const defsKey = definitions
    .map(
      (d) =>
        `${d.id}:${d.keys.join(",")}:${d.label}:${d.category}:${d.disabled}:${serializeStringArray(d.scopes)}`,
    )
    .join("|");
  const scopesOverrideKey = serializeStringArray(scopesOverride);
  const formTagsKey = Array.isArray(formTagsOverride)
    ? serializeStringArray(formTagsOverride)
    : String(formTagsOverride);
  const hasCustomTarget = target !== undefined;

  // Provider-backed registration (depend on stable `register`, never `registry`)
  React.useEffect(() => {
    if (!register) {
      return;
    }

    const unregisters: Array<() => void> = [];

    for (const def of definitions) {
      const hasHandler = typeof handlersRef.current[def.id] === "function";
      if (!hasHandler && !registerUnbound) {
        continue;
      }

      const unregister = register({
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
        handler: (event) => {
          handlersRef.current[def.id]?.(event);
        },
        skipProviderListener: hasCustomTarget,
      });

      unregisters.push(unregister);
    }

    return () => {
      for (const unregister of unregisters) {
        unregister();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    register,
    defsKey,
    boundIdsKey,
    enabled,
    registerUnbound,
    scopesOverrideKey,
    preventDefaultOverride,
    stopPropagationOverride,
    formTagsKey,
    contentEditableOverride,
    allowRepeatOverride,
    hasCustomTarget,
  ]);

  // Standalone (no provider) or custom target listener
  const needsLocalListener = !register || hasCustomTarget;

  React.useEffect(() => {
    if (!needsLocalListener || !enabled) {
      return;
    }

    const listenerTarget = resolveListenerTarget(target);
    if (!listenerTarget) {
      return;
    }

    const activeItems = definitions
      .filter((def) => !def.disabled && typeof handlersRef.current[def.id] === "function")
      .map((def) => ({
        def,
        parsedCombos: parseHotkeyCombos(def.keys),
      }));

    if (activeItems.length === 0) {
      return;
    }

    const tracker = createSequenceTracker({ timeoutMs: sequenceTimeoutMs });

    const handleKeyDown = (rawEvent: Event) => {
      const event = rawEvent as KeyboardEvent;
      const currentRegistry = registryRef.current;

      if (currentRegistry && !currentRegistry.enabled) {
        return;
      }

      const resolvedPlatform =
        platformOverride ?? currentRegistry?.platform ?? detectPlatform();

      const sequenceCandidates: SequenceCandidate<HotkeyDefinition>[] = [];
      const triggered = new Set<string>();

      const fireDef = (def: HotkeyDefinition) => {
        if (triggered.has(def.id)) {
          return;
        }
        triggered.add(def.id);

        if (preventDefaultOverride ?? def.preventDefault ?? true) {
          event.preventDefault();
        }
        if (stopPropagationOverride ?? def.stopPropagation ?? false) {
          event.stopPropagation();
        }
        handlersRef.current[def.id]?.(event);
      };

      for (const { def, parsedCombos } of activeItems) {
        const effectiveScopes = scopesOverride ?? def.scopes;
        if (
          currentRegistry &&
          !isScopeActive(effectiveScopes, currentRegistry.activeScopes)
        ) {
          continue;
        }

        const matchOpts = {
          platform: resolvedPlatform,
          enableOnFormTags: formTagsOverride ?? def.enableOnFormTags ?? false,
          enableOnContentEditable:
            contentEditableOverride ?? def.enableOnContentEditable ?? false,
          allowRepeat: allowRepeatOverride ?? def.allowRepeat ?? false,
        };

        for (let i = 0; i < parsedCombos.length; i++) {
          const combo = parsedCombos[i]!;
          if (combo.steps.length > 1) {
            sequenceCandidates.push({
              key: `${def.id}:${i}`,
              combo,
              payload: def,
              options: matchOpts,
            });
          } else if (matchesHotkeyEvent(event, combo, matchOpts)) {
            fireDef(def);
            break;
          }
        }
      }

      if (sequenceCandidates.length > 0) {
        const matched = tracker.feed(event, sequenceCandidates, resolvedPlatform);
        for (const def of matched) {
          fireDef(def);
        }
      }
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    return () => {
      listenerTarget.removeEventListener("keydown", handleKeyDown);
      tracker.reset();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    needsLocalListener,
    enabled,
    target,
    defsKey,
    boundIdsKey,
    scopesOverrideKey,
    preventDefaultOverride,
    stopPropagationOverride,
    formTagsKey,
    contentEditableOverride,
    allowRepeatOverride,
    platformOverride,
    sequenceTimeoutMs,
  ]);
}

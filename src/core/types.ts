export type Platform = "mac" | "windows" | "linux";

export type FormTagName = "input" | "textarea" | "select";

export type HotkeyComboInput = string | readonly string[];

export type HotkeyDisplayStyle = "symbols" | "text";

export type HotkeyHandler = (event: KeyboardEvent) => void;

export interface HotkeyBehaviorOptions {
  /**
   * Call `event.preventDefault()` when the hotkey matches.
   * @default true
   */
  preventDefault?: boolean;
  /**
   * Call `event.stopPropagation()` when the hotkey matches.
   * @default false
   */
  stopPropagation?: boolean;
  /**
   * Allow triggering while focus is inside form elements (`<input>`, `<textarea>`, `<select>`).
   * Pass `true` for all form tags or an explicit list of tag names.
   * @default false
   */
  enableOnFormTags?: boolean | readonly FormTagName[];
  /**
   * Allow triggering while focus is inside a `contenteditable` element.
   * @default false
   */
  enableOnContentEditable?: boolean;
  /**
   * Allow triggering on auto-repeated `keydown` events while holding a key down.
   * @default false
   */
  allowRepeat?: boolean;
}

export interface HotkeyDefinitionInput extends HotkeyBehaviorOptions {
  /**
   * One or more shortcut combos or sequences.
   * Examples: `"mod+k"`, `"alt+x"`, `"g then h"`, `["mod+k", "ctrl+p"]`.
   */
  keys: HotkeyComboInput;
  /** Human-readable action label shown in cheatsheets and command palettes. */
  label: string;
  /** Optional longer description of what the shortcut does. */
  description?: string;
  /** Optional grouping category (e.g. `"Global"`, `"Navigation"`, `"Editor"`). */
  category?: string;
  /** Extra search terms used by command palettes and cheatsheet filtering. */
  keywords?: readonly string[];
  /**
   * Active scopes in which this hotkey fires (e.g. `["editor"]`).
   * Omit or include `"*"` / `"global"` for globally active shortcuts.
   */
  scopes?: readonly string[];
  /** Disable this hotkey without removing it from the schema. */
  disabled?: boolean;
  /**
   * Include in `toCommandItems()` output by default.
   * @default true
   */
  showInCommandPalette?: boolean;
  /**
   * Include in `<ShortcutsCheatsheet />` output by default.
   * @default true
   */
  showInCheatsheet?: boolean;
  /** Optional arbitrary consumer metadata (icon identifier, href, priority, etc.). */
  meta?: Readonly<Record<string, unknown>>;
}

export interface HotkeyDefinitionWithId<TId extends string = string>
  extends HotkeyDefinitionInput {
  id: TId;
}

export interface HotkeyDefinition<
  TId extends string = string,
  TCategory extends string = string,
> extends HotkeyBehaviorOptions {
  readonly id: TId;
  readonly keys: readonly string[];
  readonly primaryKey: string;
  readonly label: string;
  readonly description?: string;
  readonly category: TCategory;
  readonly keywords: readonly string[];
  readonly scopes?: readonly string[];
  readonly disabled: boolean;
  readonly showInCommandPalette: boolean;
  readonly showInCheatsheet: boolean;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export type NormalizedCategoryOf<TDef extends HotkeyDefinitionInput> =
  "category" extends keyof TDef
    ? TDef["category"] extends infer C
      ? [Exclude<C, undefined>] extends [never]
        ? "General"
        : Exclude<C, undefined> extends string
          ? undefined extends C
            ? Exclude<C, undefined> | "General"
            : Exclude<C, undefined>
          : string
      : "General"
    : "General";

export type NormalizedKeys<K extends HotkeyComboInput> =
  K extends string
    ? K extends `${string},${string}`
      ? readonly string[]
      : readonly [K]
    : K extends readonly string[]
      ? readonly [...K]
      : never;

export type NormalizedHotkeyDefinition<
  TId extends string,
  TDef extends HotkeyDefinitionInput,
> = Omit<HotkeyDefinition<TId, NormalizedCategoryOf<TDef>>, "keys"> & {
  readonly keys: NormalizedKeys<TDef["keys"]>;
};

export type HotkeyRecordFromTuple<
  T extends readonly HotkeyDefinitionWithId[],
> = {
  [Item in T[number] as Item["id"]]: Omit<Item, "id">;
};

export type MergeHotkeyRecords<
  TA extends Record<string, HotkeyDefinitionInput>,
  TB extends Record<string, HotkeyDefinitionInput>,
> = Omit<TA, keyof TB> & TB;

export interface HotkeySchemaLike<TId extends string = string> {
  readonly __isHotkeySchema: true;
  readonly list: readonly HotkeyDefinition<TId>[];
  readonly ids: readonly TId[];
  readonly categories: readonly string[];
  has(id: string): boolean;
}

export interface HotkeySchema<
  T extends Record<string, HotkeyDefinitionInput> = Record<
    string,
    HotkeyDefinitionInput
  >,
> extends HotkeySchemaLike<keyof T & string> {
  readonly __isHotkeySchema: true;
  readonly definitions: {
    readonly [K in keyof T & string]: NormalizedHotkeyDefinition<K, T[K]>;
  };
  readonly byId: {
    readonly [K in keyof T & string]: NormalizedHotkeyDefinition<K, T[K]>;
  };
  readonly list: readonly {
    [K in keyof T & string]: NormalizedHotkeyDefinition<K, T[K]>;
  }[keyof T & string][];
  readonly ids: readonly (keyof T & string)[];
  readonly categories: readonly (
    | {
        [K in keyof T & string]: NormalizedCategoryOf<T[K]>;
      }[keyof T & string]
  )[];
  get<K extends keyof T & string>(id: K): NormalizedHotkeyDefinition<K, T[K]>;
  has(id: string): id is keyof T & string;
  pick<K extends keyof T & string>(
    ...ids: readonly K[]
  ): NormalizedHotkeyDefinition<K, T[K]>[];
  omit<K extends keyof T & string>(
    ...ids: readonly K[]
  ): {
    [P in Exclude<keyof T & string, K>]: NormalizedHotkeyDefinition<P, T[P]>;
  }[Exclude<keyof T & string, K>][];
}

export type HotkeyIdOf<TSchema> =
  TSchema extends HotkeySchema<infer T>
    ? keyof T & string
    : TSchema extends HotkeySchemaLike<infer TId>
      ? TId
      : TSchema extends readonly HotkeyDefinition<infer TId>[]
        ? TId
        : string;

export type HotkeyCategoryOf<TSchema> =
  TSchema extends HotkeySchema<infer T>
    ? {
        [K in keyof T & string]: NormalizedCategoryOf<T[K]>;
      }[keyof T & string]
    : TSchema extends readonly HotkeyDefinition<string, infer TCat>[]
      ? TCat
      : string;

export type HotkeyHandlers<TSchema> = Partial<
  Record<HotkeyIdOf<TSchema>, HotkeyHandler>
>;

export type RequiredHotkeyHandlers<TSchema> = Record<
  HotkeyIdOf<TSchema>,
  HotkeyHandler
>;

export interface ParsedKeyStep {
  readonly key: string;
  readonly mod: boolean;
  readonly meta: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly raw: string;
}

export interface ParsedHotkeyCombo {
  readonly steps: readonly ParsedKeyStep[];
  readonly isSequence: boolean;
  readonly raw: string;
}

export interface HotkeyCategoryGroup<T> {
  readonly category: string;
  readonly items: readonly T[];
}

export interface GroupHotkeysOptions<T = unknown> {
  /** Preferred category ordering; unlisted categories follow in first-seen order. */
  categoryOrder?: readonly string[];
  /** Fallback category name when an item has no category. @default "General" */
  defaultCategory?: string;
  /** Optional predicate to filter items before grouping. */
  filter?: (item: T) => boolean;
}

export interface CommandItem<TId extends string = string> {
  readonly id: TId;
  readonly label: string;
  readonly description?: string;
  readonly category: string;
  readonly keywords: readonly string[];
  /** Primary raw shortcut combo string (e.g. `"mod+k"`). */
  readonly shortcut: string;
  /** All raw shortcut combo strings configured for this hotkey. */
  readonly shortcuts: readonly string[];
  /** OS-formatted tokens for rendering keycaps (e.g. `["⌘", "K"]` or `["Ctrl", "K"]`). */
  readonly displayKeys: readonly string[];
  /** OS-formatted tokens grouped by sequence step (e.g. `[["G"], ["H"]]`). */
  readonly displaySteps: readonly (readonly string[])[];
  /** OS-formatted human-readable shortcut string (e.g. `"⌘K"`, `"Ctrl+K"`, `"G then H"`). */
  readonly displayShortcut: string;
  /** Invoke the bound hotkey handler (no-op if disabled or unbound). */
  readonly onSelect: () => void;
  readonly disabled: boolean;
  readonly scopes?: readonly string[];
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface RegisteredHotkeyLike<TId extends string = string>
  extends HotkeyDefinition<TId> {
  readonly handler?: HotkeyHandler;
  readonly enabled?: boolean;
}

export interface ToCommandItemsOptions<TId extends string = string> {
  platform?: Platform;
  style?: HotkeyDisplayStyle;
  /** Include entries with `showInCommandPalette: false`. @default false */
  includeHidden?: boolean;
  /** Include disabled entries in the returned list. @default true */
  includeDisabled?: boolean;
  /** Omit entries that have no bound handler. @default false */
  requireHandler?: boolean;
  /** Mark entries without a bound handler as `disabled: true`. @default false */
  disableUnbound?: boolean;
  /** Only include hotkeys active in at least one of these scopes. */
  scopes?: readonly string[];
  /** Fallback category when missing. @default "General" */
  defaultCategory?: string;
  /** Separator between keys in `displayShortcut` (overrides OS default). */
  separator?: string;
  /** Separator between chord steps in `displayShortcut`. @default " then " */
  sequenceSeparator?: string;
  /** Optional hook called right after a command's handler runs (e.g. close palette). */
  onAfterSelect?: (item: CommandItem<TId>) => void;
}

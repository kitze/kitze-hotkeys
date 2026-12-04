import type {
  GroupHotkeysOptions,
  HotkeyCategoryGroup,
  HotkeyDefinition,
  HotkeyDefinitionInput,
  HotkeyDefinitionWithId,
  HotkeyRecordFromTuple,
  HotkeySchema,
  HotkeySchemaLike,
  MergeHotkeyRecords,
  NormalizedCategoryOf,
  NormalizedHotkeyDefinition,
} from "./types";

function normalizeKeysArray(keys: string | readonly string[]): readonly string[] {
  if (typeof keys === "string") {
    return Object.freeze([keys]);
  }
  return Object.freeze([...keys]);
}

function normalizeDefinition<
  TId extends string,
  TDef extends HotkeyDefinitionInput,
>(id: TId, input: TDef): NormalizedHotkeyDefinition<TId, TDef> {
  const keys = normalizeKeysArray(input.keys);
  const category = (input.category ?? "General") as NormalizedCategoryOf<TDef>;

  return Object.freeze({
    id,
    keys,
    primaryKey: keys[0] ?? "",
    label: input.label,
    description: input.description,
    category,
    keywords: Object.freeze([...(input.keywords ?? [])]),
    scopes: input.scopes ? Object.freeze([...input.scopes]) : undefined,
    preventDefault: input.preventDefault,
    stopPropagation: input.stopPropagation,
    enableOnFormTags: input.enableOnFormTags,
    enableOnContentEditable: input.enableOnContentEditable,
    allowRepeat: input.allowRepeat,
    disabled: Boolean(input.disabled),
    showInCommandPalette: input.showInCommandPalette ?? true,
    showInCheatsheet: input.showInCheatsheet ?? true,
    meta: input.meta ? Object.freeze({ ...input.meta }) : undefined,
  }) as NormalizedHotkeyDefinition<TId, TDef>;
}

/**
 * Defines a strongly-typed hotkey schema from either a keyed record or an array of definitions.
 * Preserves literal hotkey IDs, categories, keys, and scopes for compile-time safety across
 * hooks, command palettes, and cheatsheets.
 */
export function defineHotkeys<
  const T extends Record<string, HotkeyDefinitionInput>,
>(definitions: T): HotkeySchema<T>;
export function defineHotkeys<
  const T extends readonly HotkeyDefinitionWithId[],
>(definitions: T): HotkeySchema<HotkeyRecordFromTuple<T>>;
export function defineHotkeys(
  input:
    | Record<string, HotkeyDefinitionInput>
    | readonly HotkeyDefinitionWithId[],
): HotkeySchema {
  const record: Record<string, HotkeyDefinitionInput> = {};

  if (Array.isArray(input)) {
    for (const item of input) {
      const { id, ...rest } = item;
      record[id] = rest;
    }
  } else {
    Object.assign(record, input);
  }

  const normalizedMap: Record<string, HotkeyDefinition> = {};
  const list: HotkeyDefinition[] = [];
  const ids: string[] = [];
  const categorySet = new Set<string>();

  for (const [id, def] of Object.entries(record)) {
    const normalized = normalizeDefinition(id, def);
    normalizedMap[id] = normalized;
    list.push(normalized);
    ids.push(id);
    categorySet.add(normalized.category);
  }

  const frozenMap = Object.freeze(normalizedMap);
  const frozenList = Object.freeze(list);
  const frozenIds = Object.freeze(ids);
  const frozenCategories = Object.freeze(Array.from(categorySet));

  const schema: HotkeySchema = {
    __isHotkeySchema: true,
    definitions: frozenMap as HotkeySchema["definitions"],
    byId: frozenMap as HotkeySchema["byId"],
    list: frozenList as HotkeySchema["list"],
    ids: frozenIds,
    categories: frozenCategories,
    get(id) {
      const entry = frozenMap[id];
      if (!entry) {
        throw new Error(`Unknown hotkey id: "${id}"`);
      }
      return entry as never;
    },
    has(id): id is string {
      return Object.prototype.hasOwnProperty.call(frozenMap, id);
    },
    pick(...pickedIds) {
      return pickedIds.map((id) => schema.get(id)) as never;
    },
    omit(...omittedIds) {
      const excluded = new Set<string>(omittedIds);
      return frozenList.filter((item) => !excluded.has(item.id)) as never;
    },
  };

  return Object.freeze(schema);
}

/**
 * Type guard checking whether a value is a `HotkeySchema` created by `defineHotkeys()`.
 */
export function isHotkeySchema(value: unknown): value is HotkeySchemaLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "__isHotkeySchema" in value &&
    (value as { __isHotkeySchema?: unknown }).__isHotkeySchema === true
  );
}

/**
 * Merges two or more hotkey schemas into one strongly-typed combined schema.
 * Later schemas override earlier entries with the same ID.
 */
export function mergeHotkeys<
  TA extends Record<string, HotkeyDefinitionInput>,
  TB extends Record<string, HotkeyDefinitionInput>,
>(a: HotkeySchema<TA>, b: HotkeySchema<TB>): HotkeySchema<MergeHotkeyRecords<TA, TB>>;
export function mergeHotkeys<
  TA extends Record<string, HotkeyDefinitionInput>,
  TB extends Record<string, HotkeyDefinitionInput>,
  TC extends Record<string, HotkeyDefinitionInput>,
>(
  a: HotkeySchema<TA>,
  b: HotkeySchema<TB>,
  c: HotkeySchema<TC>,
): HotkeySchema<MergeHotkeyRecords<MergeHotkeyRecords<TA, TB>, TC>>;
export function mergeHotkeys(
  ...schemas: readonly HotkeySchemaLike[]
): HotkeySchema;
export function mergeHotkeys(
  ...schemas: readonly HotkeySchemaLike[]
): HotkeySchema {
  const combined: Record<string, HotkeyDefinitionInput> = {};
  for (const schema of schemas) {
    for (const item of schema.list) {
      const { id, primaryKey: _primaryKey, ...rest } = item;
      combined[id] = rest;
    }
  }
  return defineHotkeys(combined);
}

/**
 * Extracts a flat readonly list of `HotkeyDefinition` items from either a `HotkeySchema`
 * or a plain array of definitions.
 */
export function resolveHotkeyList<T extends HotkeyDefinition = HotkeyDefinition>(
  hotkeys: HotkeySchemaLike | readonly T[],
): readonly T[] {
  if (isHotkeySchema(hotkeys)) {
    return hotkeys.list as unknown as readonly T[];
  }
  return hotkeys;
}

/**
 * Groups hotkeys (or command items / registered hotkeys) by their `category`.
 * Preserves first-seen category order unless `categoryOrder` is provided.
 */
export function groupHotkeysByCategory<
  T extends { readonly category?: string } = HotkeyDefinition,
>(
  hotkeys: HotkeySchemaLike | readonly T[],
  options?: GroupHotkeysOptions<T>,
): HotkeyCategoryGroup<T>[] {
  const items: readonly T[] = isHotkeySchema(hotkeys)
    ? (hotkeys.list as unknown as readonly T[])
    : hotkeys;

  const defaultCategory = options?.defaultCategory ?? "General";
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    if (options?.filter && !options.filter(item)) {
      continue;
    }
    const category = item.category?.trim() || defaultCategory;
    let bucket = buckets.get(category);
    if (!bucket) {
      bucket = [];
      buckets.set(category, bucket);
    }
    bucket.push(item);
  }

  const orderedCategories: string[] = [];
  if (options?.categoryOrder) {
    for (const cat of options.categoryOrder) {
      if (buckets.has(cat)) {
        orderedCategories.push(cat);
      }
    }
  }

  for (const cat of buckets.keys()) {
    if (!orderedCategories.includes(cat)) {
      orderedCategories.push(cat);
    }
  }

  return orderedCategories.map((category) => ({
    category,
    items: buckets.get(category) ?? [],
  }));
}

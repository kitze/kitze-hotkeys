export type {
  CommandItem,
  FormTagName,
  GroupHotkeysOptions,
  HotkeyBehaviorOptions,
  HotkeyCategoryGroup,
  HotkeyCategoryOf,
  HotkeyComboInput,
  HotkeyDefinition,
  HotkeyDefinitionInput,
  HotkeyDefinitionWithId,
  HotkeyDisplayStyle,
  HotkeyHandler,
  HotkeyHandlers,
  HotkeyIdOf,
  HotkeyRecordFromTuple,
  HotkeySchema,
  HotkeySchemaLike,
  MergeHotkeyRecords,
  NormalizedCategoryOf,
  NormalizedHotkeyDefinition,
  NormalizedKeys,
  ParsedHotkeyCombo,
  ParsedKeyStep,
  Platform,
  RegisteredHotkeyLike,
  RequiredHotkeyHandlers,
  ToCommandItemsOptions,
} from "./core/types";

export { detectPlatform, isMacPlatform } from "./core/platform";
export type { NavigatorLike } from "./core/platform";

export {
  isModifierOnlyKey,
  normalizeComboAliases,
  normalizeEventCode,
  normalizeKeyToken,
  parseHotkeyCombo,
  parseHotkeyCombos,
  splitComboAliases,
} from "./core/parser";

export {
  formatHotkeyDisplay,
  formatHotkeySteps,
  formatKeyToken,
  formatParsedStep,
  getDisplayKeys,
  splitShortcutTokens,
} from "./core/format";
export type { FormatHotkeyOptions, FormatKeyOptions } from "./core/format";

export {
  createSequenceTracker,
  isEditableTarget,
  isScopeActive,
  isTargetBlocked,
  matchesHotkeyEvent,
  matchesHotkeyStep,
  resolveEventTarget,
} from "./core/matcher";
export type {
  EditableTargetOptions,
  KeyboardEventLike,
  MatchHotkeyOptions,
  SequenceCandidate,
  SequenceTracker,
  SequenceTrackerOptions,
} from "./core/matcher";

export {
  defineHotkeys,
  groupHotkeysByCategory,
  isHotkeySchema,
  mergeHotkeys,
  resolveHotkeyList,
} from "./core/schema";

export { filterHotkeys, toCommandItems } from "./core/command-palette";

import { describe, expect, it } from "vitest";

import {
  createSequenceTracker,
  isEditableTarget,
  isScopeActive,
  matchesHotkeyEvent,
  parseHotkeyCombo,
  parseHotkeyCombos,
  type KeyboardEventLike,
} from "../../core";

describe("parseHotkeyCombo & parseHotkeyCombos", () => {
  it("parses single combos, modifier aliases, and spaced plus syntax", () => {
    const parsed = parseHotkeyCombo("mod + shift + k");
    expect(parsed.isSequence).toBe(false);
    expect(parsed.steps).toHaveLength(1);
    expect(parsed.steps[0]).toMatchObject({
      mod: true,
      shift: true,
      ctrl: false,
      alt: false,
      meta: false,
      key: "k",
    });

    const opt = parseHotkeyCombo("option+esc");
    expect(opt.steps[0]).toMatchObject({ alt: true, key: "escape" });
  });

  it("handles literal plus, comma, and space keys", () => {
    expect(parseHotkeyCombo("+").steps[0]?.key).toBe("+");
    expect(parseHotkeyCombo("mod++").steps[0]).toMatchObject({
      mod: true,
      key: "+",
    });
    expect(parseHotkeyCombo("mod+plus").steps[0]).toMatchObject({
      mod: true,
      key: "+",
    });
    expect(parseHotkeyCombo(" ").steps[0]?.key).toBe(" ");
    expect(parseHotkeyCombo("space").steps[0]?.key).toBe(" ");

    const commaAliases = parseHotkeyCombos("mod+,, ctrl+.");
    expect(commaAliases).toHaveLength(2);
    expect(commaAliases[0]?.steps[0]).toMatchObject({ mod: true, key: "," });
    expect(commaAliases[1]?.steps[0]).toMatchObject({ ctrl: true, key: "." });
  });

  it("parses multi-step sequences with 'then', '>', or spaces", () => {
    const a = parseHotkeyCombo("g then h");
    const b = parseHotkeyCombo("g > h");
    const c = parseHotkeyCombo("g h");
    const d = parseHotkeyCombo("mod+k mod+s");

    for (const seq of [a, b, c]) {
      expect(seq.isSequence).toBe(true);
      expect(seq.steps.map((s) => s.key)).toEqual(["g", "h"]);
    }

    expect(d.isSequence).toBe(true);
    expect(d.steps).toHaveLength(2);
    expect(d.steps[0]).toMatchObject({ mod: true, key: "k" });
    expect(d.steps[1]).toMatchObject({ mod: true, key: "s" });
  });
});

describe("matchesHotkeyEvent", () => {
  it("resolves mod to meta on macOS and ctrl on Windows/Linux", () => {
    const macEvent: KeyboardEventLike = { key: "k", metaKey: true };
    const winEvent: KeyboardEventLike = { key: "k", ctrlKey: true };

    expect(matchesHotkeyEvent(macEvent, "mod+k", { platform: "mac" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(winEvent, "mod+k", { platform: "mac" })).toBe(
      false,
    );
    expect(matchesHotkeyEvent(winEvent, "mod+k", { platform: "windows" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(winEvent, "mod+k", { platform: "linux" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(macEvent, "mod+k", { platform: "windows" })).toBe(
      false,
    );
  });

  it("matches macOS Option-transformed keys via event.code fallback", () => {
    const optionX: KeyboardEventLike = {
      key: "≈",
      code: "KeyX",
      altKey: true,
    };
    const optionC: KeyboardEventLike = {
      key: "ç",
      code: "KeyC",
      altKey: true,
    };

    expect(matchesHotkeyEvent(optionX, "alt+x", { platform: "mac" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(optionC, "alt+c", { platform: "mac" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(optionX, "alt+c", { platform: "mac" })).toBe(
      false,
    );
  });

  it("handles shifted punctuation cleanly without loosening letter shift checks", () => {
    const question: KeyboardEventLike = {
      key: "?",
      code: "Slash",
      shiftKey: true,
    };
    const shiftA: KeyboardEventLike = {
      key: "A",
      code: "KeyA",
      shiftKey: true,
    };

    expect(matchesHotkeyEvent(question, "?")).toBe(true);
    expect(matchesHotkeyEvent(question, "shift+?")).toBe(true);
    expect(matchesHotkeyEvent(question, "shift+/")).toBe(true);
    expect(matchesHotkeyEvent(shiftA, "a")).toBe(false);
    expect(matchesHotkeyEvent(shiftA, "shift+a")).toBe(true);
  });

  it("suppresses repeat and IME composition events by default", () => {
    expect(
      matchesHotkeyEvent(
        { key: "k", metaKey: true, repeat: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);
    expect(
      matchesHotkeyEvent(
        { key: "k", metaKey: true, repeat: true },
        "mod+k",
        { platform: "mac", allowRepeat: true },
      ),
    ).toBe(true);
    expect(
      matchesHotkeyEvent(
        { key: "k", metaKey: true, isComposing: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);
    expect(
      matchesHotkeyEvent(
        { key: "Process", keyCode: 229, metaKey: true },
        "mod+k",
        { platform: "mac" },
      ),
    ).toBe(false);
  });

  it("guards editable targets and honors enableOnFormTags / enableOnContentEditable", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const nestedChild = document.createElement("span");
    editable.appendChild(nestedChild);
    const button = document.createElement("button");

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(editable)).toBe(true);
    expect(isEditableTarget(nestedChild)).toBe(true);
    expect(isEditableTarget(button)).toBe(false);

    const inputEvent: KeyboardEventLike = {
      key: "k",
      metaKey: true,
      target: input,
    };
    const textareaEvent: KeyboardEventLike = {
      key: "k",
      metaKey: true,
      target: textarea,
    };
    const editableEvent: KeyboardEventLike = {
      key: "k",
      metaKey: true,
      target: nestedChild,
    };

    expect(matchesHotkeyEvent(inputEvent, "mod+k", { platform: "mac" })).toBe(
      false,
    );
    expect(
      matchesHotkeyEvent(inputEvent, "mod+k", {
        platform: "mac",
        enableOnFormTags: true,
      }),
    ).toBe(true);
    expect(
      matchesHotkeyEvent(inputEvent, "mod+k", {
        platform: "mac",
        enableOnFormTags: ["input"],
      }),
    ).toBe(true);
    expect(
      matchesHotkeyEvent(textareaEvent, "mod+k", {
        platform: "mac",
        enableOnFormTags: ["input"],
      }),
    ).toBe(false);

    expect(
      matchesHotkeyEvent(editableEvent, "mod+k", { platform: "mac" }),
    ).toBe(false);
    expect(
      matchesHotkeyEvent(editableEvent, "mod+k", {
        platform: "mac",
        enableOnContentEditable: true,
      }),
    ).toBe(true);
  });
});

describe("isScopeActive & createSequenceTracker", () => {
  it("evaluates global, scoped, and wildcard scopes", () => {
    expect(isScopeActive(undefined, ["global"])).toBe(true);
    expect(isScopeActive(undefined, ["modal"])).toBe(false);
    expect(isScopeActive(["editor"], ["global", "editor"])).toBe(true);
    expect(isScopeActive(["editor"], ["global"])).toBe(false);
    expect(isScopeActive(["*"], ["modal"])).toBe(true);
    expect(isScopeActive(["editor"], ["*"])).toBe(true);
  });

  it("tracks overlapping sequences, bare modifier presses, retries, and timeouts", () => {
    let time = 1000;
    const tracker = createSequenceTracker({
      timeoutMs: 800,
      now: () => time,
    });

    const candidates = [
      { key: "go-home", combo: parseHotkeyCombo("g then h"), payload: "home" },
      {
        key: "go-settings",
        combo: parseHotkeyCombo("g then s"),
        payload: "settings",
      },
      {
        key: "chord-save",
        combo: parseHotkeyCombo("mod+k mod+s"),
        payload: "chordSave",
      },
    ];

    // Overlapping prefix: g -> s
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    expect(tracker.pendingCount).toBe(2);
    time += 200;
    expect(tracker.feed({ key: "s" }, candidates, "mac")).toEqual(["settings"]);
    expect(tracker.pendingCount).toBe(0);

    // Restart mid-sequence: g -> g -> h
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "h" }, candidates, "mac")).toEqual(["home"]);

    // Timeout expiry
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    time += 1000;
    expect(tracker.feed({ key: "h" }, candidates, "mac")).toEqual([]);

    // Multi-chord with bare Meta modifier keydown in between
    expect(
      tracker.feed({ key: "k", metaKey: true }, candidates, "mac"),
    ).toEqual([]);
    expect(tracker.feed({ key: "Meta", metaKey: true }, candidates, "mac")).toEqual([]);
    time += 150;
    expect(
      tracker.feed({ key: "s", metaKey: true }, candidates, "mac"),
    ).toEqual(["chordSave"]);
  });
});

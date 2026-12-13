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

  it("rejects malformed combos, invalid modifiers, trailing separators, and invalid sequence steps", () => {
    const malformed = [
      "a+b",
      "ctrll+k",
      "k+mod",
      "mod+",
      "mod+shift+",
      "+k",
      "++",
      "mod+++",
      "mod++k",
      "ctrl+ctrl+k",
      "shift+shift",
      "g then a+b",
      "g then ctrll+k",
      "g then",
      "g then ",
      "then h",
      "g then then h",
      "g > > h",
      "g > ",
      "> h",
    ];

    for (const raw of malformed) {
      expect(parseHotkeyCombo(raw).steps, `expected "${raw}" to be rejected`).toEqual([]);
      expect(parseHotkeyCombos(raw), `expected "${raw}" combos to be empty`).toEqual([]);
    }

    // Valid punctuation & spaced-plus combos must still parse cleanly
    expect(parseHotkeyCombo("mod + +").steps[0]).toMatchObject({
      mod: true,
      key: "+",
    });
    expect(parseHotkeyCombo(">").steps[0]).toMatchObject({ key: ">" });
    expect(parseHotkeyCombo("shift+>").steps[0]).toMatchObject({
      shift: true,
      key: ">",
    });
    expect(parseHotkeyCombo(",").steps[0]).toMatchObject({ key: "," });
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

    const bang: KeyboardEventLike = {
      key: "!",
      code: "Digit1",
      shiftKey: true,
    };
    expect(matchesHotkeyEvent(bang, "shift+1")).toBe(true);
  });

  it("preserves logical letters on international layouts (QWERTZ/AZERTY) without physical-code cross-matching", () => {
    // German QWERTZ: physical KeyY produces logical "Z"
    const qwertzShiftZ: KeyboardEventLike = {
      key: "Z",
      code: "KeyY",
      shiftKey: true,
    };
    expect(matchesHotkeyEvent(qwertzShiftZ, "shift+z")).toBe(true);
    expect(matchesHotkeyEvent(qwertzShiftZ, "shift+y")).toBe(false);

    // French AZERTY: physical KeyA produces logical "Q"
    const azertyShiftQ: KeyboardEventLike = {
      key: "Q",
      code: "KeyA",
      shiftKey: true,
    };
    expect(matchesHotkeyEvent(azertyShiftQ, "shift+q")).toBe(true);
    expect(matchesHotkeyEvent(azertyShiftQ, "shift+a")).toBe(false);

    // Non-transformed Alt+letter on QWERTZ should also respect logical letter
    const qwertzAltZ: KeyboardEventLike = {
      key: "z",
      code: "KeyY",
      altKey: true,
    };
    expect(matchesHotkeyEvent(qwertzAltZ, "alt+z", { platform: "windows" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(qwertzAltZ, "alt+y", { platform: "windows" })).toBe(
      false,
    );
  });

  it("matches standalone modifier bindings against real KeyboardEvents", () => {
    const shiftEvt = new KeyboardEvent("keydown", {
      key: "Shift",
      code: "ShiftLeft",
      shiftKey: true,
    });
    const ctrlEvt = new KeyboardEvent("keydown", {
      key: "Control",
      code: "ControlLeft",
      ctrlKey: true,
    });
    const altEvt = new KeyboardEvent("keydown", {
      key: "Alt",
      code: "AltLeft",
      altKey: true,
    });
    const metaEvt = new KeyboardEvent("keydown", {
      key: "Meta",
      code: "MetaLeft",
      metaKey: true,
    });
    const ctrlShiftEvt = new KeyboardEvent("keydown", {
      key: "Shift",
      code: "ShiftLeft",
      ctrlKey: true,
      shiftKey: true,
    });

    expect(matchesHotkeyEvent(shiftEvt, "shift")).toBe(true);
    expect(matchesHotkeyEvent(ctrlShiftEvt, "shift")).toBe(false);
    expect(matchesHotkeyEvent(ctrlShiftEvt, "ctrl+shift")).toBe(true);
    expect(matchesHotkeyEvent(shiftEvt, "ctrl+shift")).toBe(false);

    expect(matchesHotkeyEvent(ctrlEvt, "ctrl")).toBe(true);
    expect(matchesHotkeyEvent(ctrlEvt, "control")).toBe(true);
    expect(matchesHotkeyEvent(altEvt, "alt")).toBe(true);
    expect(matchesHotkeyEvent(metaEvt, "meta")).toBe(true);

    // Platform-dependent standalone "mod"
    expect(matchesHotkeyEvent(metaEvt, "mod", { platform: "mac" })).toBe(true);
    expect(matchesHotkeyEvent(ctrlEvt, "mod", { platform: "mac" })).toBe(false);
    expect(matchesHotkeyEvent(ctrlEvt, "mod", { platform: "windows" })).toBe(
      true,
    );
    expect(matchesHotkeyEvent(metaEvt, "mod", { platform: "windows" })).toBe(
      false,
    );
    expect(matchesHotkeyEvent(ctrlEvt, "mod", { platform: "linux" })).toBe(true);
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

  it("handles repeated prefixes, suffix overlap, and simultaneous shorter/longer sequences", () => {
    let time = 1000;
    const tracker = createSequenceTracker({ timeoutMs: 1000, now: () => time });

    // Repeated prefix: "g g h" on "g g g h"
    const repeated = [
      { key: "ggh", combo: parseHotkeyCombo("g g h"), payload: "ggh" },
    ];
    expect(tracker.feed({ key: "g" }, repeated, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "g" }, repeated, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "g" }, repeated, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "h" }, repeated, "mac")).toEqual(["ggh"]);

    // Suffix overlap: "a b a b c" on "a b a b a b c"
    const overlap = [
      { key: "ababc", combo: parseHotkeyCombo("a b a b c"), payload: "ababc" },
    ];
    for (const k of ["a", "b", "a", "b", "a", "b"]) {
      time += 50;
      expect(tracker.feed({ key: k }, overlap, "mac")).toEqual([]);
    }
    time += 50;
    expect(tracker.feed({ key: "c" }, overlap, "mac")).toEqual(["ababc"]);

    // Simultaneous shorter "g h" and longer "g h i", plus unrelated "h j"
    const shared = [
      { key: "gh", combo: parseHotkeyCombo("g h"), payload: "gh" },
      { key: "ghi", combo: parseHotkeyCombo("g h i"), payload: "ghi" },
      { key: "hj", combo: parseHotkeyCombo("h j"), payload: "hj" },
    ];
    time += 100;
    expect(tracker.feed({ key: "g" }, shared, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "h" }, shared, "mac")).toEqual(["gh"]);
    // Pressing "i" completes the longer "g h i"
    time += 100;
    expect(tracker.feed({ key: "i" }, shared, "mac")).toEqual(["ghi"]);

    // Completing "g h" should NOT start unrelated "h j"
    time += 100;
    expect(tracker.feed({ key: "g" }, shared, "mac")).toEqual([]);
    time += 100;
    expect(tracker.feed({ key: "h" }, shared, "mac")).toEqual(["gh"]);
    time += 100;
    expect(tracker.feed({ key: "j" }, shared, "mac")).toEqual([]);
  });

  it("preserves in-progress sequence cursors across ignored auto-repeat events without refreshing timeout", () => {
    let time = 1000;
    const tracker = createSequenceTracker({ timeoutMs: 800, now: () => time });
    const candidates = [
      { key: "gh", combo: parseHotkeyCombo("g then h"), payload: "home" },
    ];

    // Normal g -> repeated g -> h within original timeout => matches
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    time = 1300;
    expect(tracker.feed({ key: "g", repeat: true }, candidates, "mac")).toEqual(
      [],
    );
    expect(tracker.pendingCount).toBe(1);
    time = 1600;
    expect(tracker.feed({ key: "h" }, candidates, "mac")).toEqual(["home"]);

    // Normal g (t=2000) -> repeated g (t=2500) -> h (t=2900 > 2000+800) => expired!
    time = 2000;
    expect(tracker.feed({ key: "g" }, candidates, "mac")).toEqual([]);
    time = 2500;
    expect(tracker.feed({ key: "g", repeat: true }, candidates, "mac")).toEqual(
      [],
    );
    time = 2900;
    expect(tracker.feed({ key: "h" }, candidates, "mac")).toEqual([]);
  });
});

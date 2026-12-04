import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  defineHotkeys,
  HotkeyProvider,
  useHotkey,
  useHotkeyRegistry,
  useRegisteredHotkeys,
  type CommandItem,
} from "../../index";

const appHotkeys = defineHotkeys({
  toggleTheme: {
    keys: "alt+x",
    label: "Toggle Theme",
    description: "Switch light and dark theme",
    category: "Global",
  },
  togglePalette: {
    keys: "mod+k",
    label: "Toggle Command Palette",
    category: "Global",
    enableOnFormTags: true,
  },
  goHome: {
    keys: "g then h",
    label: "Go Home",
    category: "Navigation",
  },
  editorSave: {
    keys: "mod+s",
    label: "Save Document",
    category: "Editor",
    scopes: ["editor"],
  },
});

describe("<HotkeyProvider> & useHotkeyRegistry", () => {
  it("throws when useHotkeyRegistry is called outside <HotkeyProvider>", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    function BadComponent() {
      useHotkeyRegistry();
      return null;
    }

    expect(() => render(<BadComponent />)).toThrow(
      "useHotkeyRegistry must be used within a <HotkeyProvider>.",
    );
    spy.mockRestore();
  });

  it("manages live registrations, scopes, and getCommandItems()", () => {
    const onSave = vi.fn();
    const onTheme = vi.fn();
    let capturedCommands: CommandItem[] = [];

    function EditorPanel() {
      useHotkey("mod+s", onSave, {
        id: "save",
        label: "Save",
        category: "Editor",
        scopes: ["editor"],
      });
      return <div>Editor</div>;
    }

    function Inspector() {
      const registry = useHotkeyRegistry();
      capturedCommands = registry.getCommandItems();
      return (
        <div>
          <span data-testid="count">{registry.hotkeys.length}</span>
          <span data-testid="scopes">{registry.activeScopes.join(",")}</span>
          <span data-testid="platform">{registry.platform}</span>
          <button onClick={() => registry.enableScope("editor")}>
            enable-editor
          </button>
          <button onClick={() => registry.disableScope("editor")}>
            disable-editor
          </button>
          <button onClick={() => registry.setActiveScopes(["editor"])}>
            only-editor
          </button>
        </div>
      );
    }

    function GlobalShortcuts({ showEditor }: { showEditor: boolean }) {
      useHotkey("alt+x", onTheme, {
        id: "theme",
        label: "Toggle Theme",
        category: "Global",
      });
      return (
        <>
          <Inspector />
          {showEditor && <EditorPanel />}
        </>
      );
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac">
        <GlobalShortcuts showEditor />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("count").textContent).toBe("2");
    expect(screen.getByTestId("platform").textContent).toBe("mac");
    expect(screen.getByTestId("scopes").textContent).toBe("global");

    // Global fires, editor scope does NOT fire yet
    fireEvent.keyDown(window, { key: "x", code: "KeyX", altKey: true });
    expect(onTheme).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(onSave).toHaveBeenCalledTimes(0);

    // Enable editor scope -> both global and editor fire
    fireEvent.click(screen.getByText("enable-editor"));
    expect(screen.getByTestId("scopes").textContent).toBe("global,editor");
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);

    // Live command items reflect active scopes and execute bound handlers
    expect(capturedCommands.map((c) => c.id).sort()).toEqual(["save", "theme"]);
    act(() => {
      capturedCommands.find((c) => c.id === "save")?.onSelect();
    });
    expect(onSave).toHaveBeenCalledTimes(2);

    // Exclusive editor scope pauses global hotkey
    fireEvent.click(screen.getByText("only-editor"));
    fireEvent.keyDown(window, { key: "x", code: "KeyX", altKey: true });
    expect(onTheme).toHaveBeenCalledTimes(1);

    // Unmounting EditorPanel removes it from live registry
    rerender(
      <HotkeyProvider platform="mac">
        <GlobalShortcuts showEditor={false} />
      </HotkeyProvider>,
    );
    expect(screen.getByTestId("count").textContent).toBe("1");
  });

  it("respects the global enabled={false} kill switch", () => {
    const onTrigger = vi.fn();

    function Child() {
      useHotkey("mod+k", onTrigger, { label: "Palette" });
      return null;
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac" enabled={false}>
        <Child />
      </HotkeyProvider>,
    );

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(onTrigger).not.toHaveBeenCalled();

    rerender(
      <HotkeyProvider platform="mac" enabled>
        <Child />
      </HotkeyProvider>,
    );

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });
});

describe("useHotkey & useRegisteredHotkeys", () => {
  it("registers typed schema hotkeys, fires combos & sequences, and suppresses editable inputs", () => {
    const onTheme = vi.fn();
    const onPalette = vi.fn();
    const onGoHome = vi.fn();
    const onSave = vi.fn();

    function App() {
      useRegisteredHotkeys(appHotkeys, {
        toggleTheme: onTheme,
        togglePalette: onPalette,
        goHome: onGoHome,
        editorSave: onSave,
      });
      return (
        <div>
          <input data-testid="search-input" />
          <textarea data-testid="notes" />
        </div>
      );
    }

    render(
      <HotkeyProvider platform="windows" defaultScopes={["global", "editor"]}>
        <App />
      </HotkeyProvider>,
    );

    // Windows mod+k -> Ctrl+K
    const winEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      cancelable: true,
    });
    window.dispatchEvent(winEvent);
    expect(onPalette).toHaveBeenCalledTimes(1);
    expect(winEvent.defaultPrevented).toBe(true);

    // Sequence: g then h
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "h" });
    expect(onGoHome).toHaveBeenCalledTimes(1);

    // Editable input suppresses alt+x (enableOnFormTags defaults to false)
    const input = screen.getByTestId("search-input");
    fireEvent.keyDown(input, { key: "x", altKey: true });
    expect(onTheme).toHaveBeenCalledTimes(0);

    // Editable input ALLOWS mod+k because togglePalette has enableOnFormTags: true
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(onPalette).toHaveBeenCalledTimes(2);

    // Scoped editor hotkey fires when editor scope is active
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("always calls the latest handler closure without re-registering", () => {
    const seenValues: number[] = [];
    let renderCount = 0;

    function Counter() {
      const [count, setCount] = React.useState(0);
      useHotkey("mod+j", () => {
        seenValues.push(count);
        setCount((c) => c + 1);
      });
      return <span data-testid="val">{count}</span>;
    }

    function RegistryObserver() {
      const { hotkeys } = useHotkeyRegistry();
      renderCount += 1;
      return <span data-testid="reg-count">{hotkeys.length}</span>;
    }

    render(
      <HotkeyProvider platform="mac">
        <Counter />
        <RegistryObserver />
      </HotkeyProvider>,
    );

    const rendersAfterMount = renderCount;
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    fireEvent.keyDown(window, { key: "j", metaKey: true });

    expect(seenValues).toEqual([0, 1]);
    expect(screen.getByTestId("val").textContent).toBe("2");
    // Registry observer did not re-render because handler closure updates via ref
    expect(renderCount).toBe(rendersAfterMount);
  });

  it("works standalone without <HotkeyProvider> for both useHotkey and useRegisteredHotkeys", () => {
    const onSingle = vi.fn();
    const onSeq = vi.fn();
    const onSchema = vi.fn();

    function Standalone() {
      useHotkey("mod+k", onSingle, { platform: "mac", preventDefault: false });
      useHotkey("g then d", onSeq, { platform: "mac" });
      useRegisteredHotkeys(
        appHotkeys,
        { toggleTheme: onSchema },
        { platform: "mac" },
      );
      return null;
    }

    render(<Standalone />);

    const evt = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(evt);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(evt.defaultPrevented).toBe(false);

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "d" });
    expect(onSeq).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "≈", code: "KeyX", altKey: true });
    expect(onSchema).toHaveBeenCalledTimes(1);
  });

  it("scopes events to a custom target ref while still registering in <HotkeyProvider>", () => {
    const onPanelAction = vi.fn();

    function ScopedPanel() {
      const panelRef = React.useRef<HTMLDivElement>(null);
      useHotkey("mod+enter", onPanelAction, {
        id: "panel-submit",
        label: "Submit Panel",
        target: panelRef,
      });
      const { hotkeys } = useHotkeyRegistry();
      return (
        <div>
          <div ref={panelRef} tabIndex={0} data-testid="panel" />
          <span data-testid="registered-ids">
            {hotkeys.map((h) => h.id).join(",")}
          </span>
        </div>
      );
    }

    render(
      <HotkeyProvider platform="mac">
        <ScopedPanel />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("registered-ids").textContent).toBe(
      "panel-submit",
    );

    // Pressing on window does NOT trigger the panel-scoped shortcut
    fireEvent.keyDown(window, { key: "Enter", metaKey: true });
    expect(onPanelAction).toHaveBeenCalledTimes(0);

    // Pressing inside panel DOES trigger it
    fireEvent.keyDown(screen.getByTestId("panel"), {
      key: "Enter",
      metaKey: true,
    });
    expect(onPanelAction).toHaveBeenCalledTimes(1);
  });

  it("supports controlled activeScopes, toggleScope, registerUnbound, and contenteditable guard", () => {
    const onEditable = vi.fn();
    const onGlobal = vi.fn();
    const onModal = vi.fn();

    function ControlledApp({ scopes }: { scopes: string[] }) {
      useHotkey("mod+b", onEditable, {
        enableOnContentEditable: true,
        scopes: ["editor"],
      });
      useRegisteredHotkeys(
        appHotkeys,
        { toggleTheme: onGlobal },
        { registerUnbound: true },
      );
      useHotkey("escape", onModal, { scopes: ["modal"] });

      const { hotkeys } = useHotkeyRegistry();
      return (
        <div>
          <div contentEditable suppressContentEditableWarning data-testid="ce" />
          <span data-testid="total-registered">{hotkeys.length}</span>
          <span data-testid="active-scopes">{scopes.join(",")}</span>
        </div>
      );
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac" activeScopes={["global", "editor"]}>
        <ControlledApp scopes={["global", "editor"]} />
      </HotkeyProvider>,
    );

    // 4 from appHotkeys (registerUnbound: true) + mod+b + escape = 6
    expect(screen.getByTestId("total-registered").textContent).toBe("6");

    // contenteditable allows mod+b when enableOnContentEditable: true
    fireEvent.keyDown(screen.getByTestId("ce"), { key: "b", metaKey: true });
    expect(onEditable).toHaveBeenCalledTimes(1);

    // modal scope is inactive
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onModal).toHaveBeenCalledTimes(0);

    // Switch controlled scopes to ["modal"] -> modal fires, global paused
    rerender(
      <HotkeyProvider platform="mac" activeScopes={["modal"]}>
        <ControlledApp scopes={["modal"]} />
      </HotkeyProvider>,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onModal).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "x", code: "KeyX", altKey: true });
    expect(onGlobal).toHaveBeenCalledTimes(0);
  });
});

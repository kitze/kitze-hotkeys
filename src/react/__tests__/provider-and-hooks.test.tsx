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

  it("handles inline meta objects in useHotkey without infinite update loops and updates meta in-place", () => {
    const fnValue = () => "non-serializable";
    let renderCount = 0;

    function ConsumerWithInlineMeta({
      icon,
      tick,
    }: {
      icon: string;
      tick: number;
    }) {
      renderCount += 1;
      const { hotkeys } = useHotkeyRegistry();
      useHotkey("mod+k", () => {}, {
        id: "search",
        label: "Search",
        meta: { icon, fn: fnValue },
      });
      return (
        <div>
          <span data-testid="tick">{tick}</span>
          <span data-testid="count">{hotkeys.length}</span>
          <span data-testid="reg-id">{hotkeys[0]?.registrationId ?? ""}</span>
          <span data-testid="meta-icon">
            {String(hotkeys[0]?.meta?.icon ?? "")}
          </span>
        </div>
      );
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac">
        <ConsumerWithInlineMeta icon="search" tick={0} />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("meta-icon").textContent).toBe("search");
    const initialRegId = screen.getByTestId("reg-id").textContent;
    expect(initialRegId).toBeTruthy();
    expect(renderCount).toBeLessThan(10);

    // Unrelated rerender with fresh inline meta object keeps same registrationId
    rerender(
      <HotkeyProvider platform="mac">
        <ConsumerWithInlineMeta icon="search" tick={1} />
      </HotkeyProvider>,
    );
    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("reg-id").textContent).toBe(initialRegId);

    // Changing meta contents updates snapshot in-place without replacing registrationId
    rerender(
      <HotkeyProvider platform="mac">
        <ConsumerWithInlineMeta icon="filter" tick={2} />
      </HotkeyProvider>,
    );
    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(screen.getByTestId("reg-id").textContent).toBe(initialRegId);
    expect(screen.getByTestId("meta-icon").textContent).toBe("filter");
  });

  it("propagates schema updates for all behavior and presentation fields in provider and standalone modes", () => {
    const providerHandler = vi.fn();
    const standaloneHandler = vi.fn();
    let latestHotkeys: ReturnType<typeof useHotkeyRegistry>["hotkeys"] = [];

    function ProviderConsumer({
      schema,
    }: {
      schema: ReturnType<typeof makeSchema>;
    }) {
      useRegisteredHotkeys(schema, { action: providerHandler });
      const { hotkeys } = useHotkeyRegistry();
      latestHotkeys = hotkeys;
      return (
        <div>
          <input data-testid="p-input" />
          <div contentEditable suppressContentEditableWarning data-testid="p-ce" />
        </div>
      );
    }

    function StandaloneConsumer({
      schema,
    }: {
      schema: ReturnType<typeof makeSchema>;
    }) {
      useRegisteredHotkeys(
        schema,
        { action: standaloneHandler },
        { platform: "mac" },
      );
      return (
        <div>
          <input data-testid="s-input" />
          <div contentEditable suppressContentEditableWarning data-testid="s-ce" />
        </div>
      );
    }

    const makeSchema = (overrides: Record<string, unknown> = {}) =>
      defineHotkeys({
        action: {
          keys: "mod+k",
          label: "Action",
          category: "Global",
          preventDefault: true,
          stopPropagation: false,
          enableOnFormTags: false,
          enableOnContentEditable: false,
          allowRepeat: false,
          description: "Initial desc",
          keywords: ["alpha"],
          showInCommandPalette: true,
          showInCheatsheet: true,
          meta: { badge: "v1" },
          ...overrides,
        },
      });

    const pRender = render(
      <HotkeyProvider platform="mac">
        <ProviderConsumer schema={makeSchema()} />
      </HotkeyProvider>,
    );

    // 1. preventDefault: true -> false
    const evtBefore = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(evtBefore);
    expect(evtBefore.defaultPrevented).toBe(true);

    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer schema={makeSchema({ preventDefault: false })} />
      </HotkeyProvider>,
    );
    const evtAfter = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(evtAfter);
    expect(evtAfter.defaultPrevented).toBe(false);

    // 2. stopPropagation: false -> true
    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer schema={makeSchema({ stopPropagation: true })} />
      </HotkeyProvider>,
    );
    const stopSpy = vi.fn();
    const stopEvt = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      cancelable: true,
    });
    stopEvt.stopPropagation = stopSpy;
    window.dispatchEvent(stopEvt);
    expect(stopSpy).toHaveBeenCalledTimes(1);

    // 3. enableOnFormTags: false -> true
    const pInput = screen.getByTestId("p-input");
    providerHandler.mockClear();
    fireEvent.keyDown(pInput, { key: "k", metaKey: true });
    expect(providerHandler).toHaveBeenCalledTimes(0);

    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer schema={makeSchema({ enableOnFormTags: true })} />
      </HotkeyProvider>,
    );
    fireEvent.keyDown(pInput, { key: "k", metaKey: true });
    expect(providerHandler).toHaveBeenCalledTimes(1);

    // 4. enableOnContentEditable: false -> true
    const pCe = screen.getByTestId("p-ce");
    providerHandler.mockClear();
    fireEvent.keyDown(pCe, { key: "k", metaKey: true });
    expect(providerHandler).toHaveBeenCalledTimes(0);

    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer
          schema={makeSchema({ enableOnContentEditable: true })}
        />
      </HotkeyProvider>,
    );
    fireEvent.keyDown(pCe, { key: "k", metaKey: true });
    expect(providerHandler).toHaveBeenCalledTimes(1);

    // 5. allowRepeat: false -> true
    providerHandler.mockClear();
    fireEvent.keyDown(window, { key: "k", metaKey: true, repeat: true });
    expect(providerHandler).toHaveBeenCalledTimes(0);

    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer schema={makeSchema({ allowRepeat: true })} />
      </HotkeyProvider>,
    );
    fireEvent.keyDown(window, { key: "k", metaKey: true, repeat: true });
    expect(providerHandler).toHaveBeenCalledTimes(1);

    // 6. Presentation & metadata fields: description, keywords, showInCommandPalette, showInCheatsheet, meta
    pRender.rerender(
      <HotkeyProvider platform="mac">
        <ProviderConsumer
          schema={makeSchema({
            description: "Updated desc",
            keywords: ["beta", "gamma"],
            showInCommandPalette: false,
            showInCheatsheet: false,
            meta: { badge: "v2" },
          })}
        />
      </HotkeyProvider>,
    );
    expect(latestHotkeys[0]?.description).toBe("Updated desc");
    expect(latestHotkeys[0]?.keywords).toEqual(["beta", "gamma"]);
    expect(latestHotkeys[0]?.showInCommandPalette).toBe(false);
    expect(latestHotkeys[0]?.showInCheatsheet).toBe(false);
    expect(latestHotkeys[0]?.meta).toEqual({ badge: "v2" });

    pRender.unmount();

    // Standalone mode: preventDefault, enableOnFormTags, allowRepeat updates
    const sRender = render(<StandaloneConsumer schema={makeSchema()} />);
    const sInput = screen.getByTestId("s-input");
    fireEvent.keyDown(sInput, { key: "k", metaKey: true });
    expect(standaloneHandler).toHaveBeenCalledTimes(0);

    sRender.rerender(
      <StandaloneConsumer
        schema={makeSchema({
          preventDefault: false,
          enableOnFormTags: true,
          allowRepeat: true,
        })}
      />,
    );
    const sEvt = new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      repeat: true,
      cancelable: true,
      bubbles: true,
    });
    sInput.dispatchEvent(sEvt);
    expect(standaloneHandler).toHaveBeenCalledTimes(1);
    expect(sEvt.defaultPrevented).toBe(false);
    sRender.unmount();
  });

  it("applies provider enabled={false} to getCommandItems() including previously obtained items and re-enabling", () => {
    const onRun = vi.fn();
    const onAfterSelect = vi.fn();
    let getCommands: ReturnType<typeof useHotkeyRegistry>["getCommandItems"] =
      () => [];

    function Harness() {
      useHotkey("mod+k", onRun, { id: "run", label: "Run" });
      const registry = useHotkeyRegistry();
      getCommands = registry.getCommandItems;
      return null;
    }

    // 1. Initially disabled
    const { rerender } = render(
      <HotkeyProvider platform="mac" enabled={false}>
        <Harness />
      </HotkeyProvider>,
    );

    const initiallyDisabled = getCommands({ onAfterSelect });
    expect(initiallyDisabled).toHaveLength(1);
    expect(initiallyDisabled[0]?.disabled).toBe(true);
    expect(getCommands({ includeDisabled: false })).toEqual([]);
    initiallyDisabled[0]?.onSelect();
    expect(onRun).not.toHaveBeenCalled();
    expect(onAfterSelect).not.toHaveBeenCalled();

    // 2. Enable provider -> items become enabled and runnable
    rerender(
      <HotkeyProvider platform="mac" enabled={true}>
        <Harness />
      </HotkeyProvider>,
    );
    const enabledItems = getCommands({ onAfterSelect });
    expect(enabledItems[0]?.disabled).toBe(false);
    enabledItems[0]?.onSelect();
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onAfterSelect).toHaveBeenCalledTimes(1);
    expect(onAfterSelect).toHaveBeenCalledWith(enabledItems[0]);

    // 3. Disable provider -> previously obtained command item must NOT execute handler or onAfterSelect
    rerender(
      <HotkeyProvider platform="mac" enabled={false}>
        <Harness />
      </HotkeyProvider>,
    );
    enabledItems[0]?.onSelect();
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(onAfterSelect).toHaveBeenCalledTimes(1);

    const afterDisable = getCommands({ onAfterSelect });
    expect(afterDisable[0]?.disabled).toBe(true);
    afterDisable[0]?.onSelect();
    expect(onRun).toHaveBeenCalledTimes(1);

    // 4. Re-enable provider -> executes again
    rerender(
      <HotkeyProvider platform="mac" enabled={true}>
        <Harness />
      </HotkeyProvider>,
    );
    const reEnabled = getCommands({ onAfterSelect });
    expect(reEnabled[0]?.disabled).toBe(false);
    reEnabled[0]?.onSelect();
    expect(onRun).toHaveBeenCalledTimes(2);
    expect(onAfterSelect).toHaveBeenCalledTimes(2);
  });

  it("keeps unbound registrations non-executable and non-preventing while exposing them to cheatsheet/command options", () => {
    const boundHandler = vi.fn();
    let registryRef!: ReturnType<typeof useHotkeyRegistry>;

    const schema = defineHotkeys({
      bound: { keys: "mod+b", label: "Bound Action", category: "Global" },
      unbound: { keys: "mod+u", label: "Unbound Docs", category: "Global" },
    });

    function App() {
      useRegisteredHotkeys(
        schema,
        { bound: boundHandler },
        { registerUnbound: true },
      );
      registryRef = useHotkeyRegistry();
      return null;
    }

    render(
      <HotkeyProvider platform="mac">
        <App />
      </HotkeyProvider>,
    );

    // Also test imperative registration without handler
    let unregisterImperative!: () => void;
    act(() => {
      unregisterImperative = registryRef.register({
        id: "imperative-unbound",
        keys: "mod+i",
        label: "Imperative Docs Only",
      });
    });

    // All three appear in registry (visible to cheatsheet)
    expect(registryRef.hotkeys.map((h) => h.id)).toEqual([
      "bound",
      "unbound",
      "imperative-unbound",
    ]);

    // Unbound shortcuts must NOT call preventDefault()
    const unboundEvt = new KeyboardEvent("keydown", {
      key: "u",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(unboundEvt);
    expect(unboundEvt.defaultPrevented).toBe(false);

    const impEvt = new KeyboardEvent("keydown", {
      key: "i",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(impEvt);
    expect(impEvt.defaultPrevented).toBe(false);

    // Bound shortcut DOES preventDefault and execute
    const boundEvt = new KeyboardEvent("keydown", {
      key: "b",
      metaKey: true,
      cancelable: true,
    });
    window.dispatchEvent(boundEvt);
    expect(boundEvt.defaultPrevented).toBe(true);
    expect(boundHandler).toHaveBeenCalledTimes(1);

    // requireHandler: true excludes unbound entries
    const requiredOnly = registryRef.getCommandItems({ requireHandler: true });
    expect(requiredOnly.map((i) => i.id)).toEqual(["bound"]);

    // disableUnbound: true marks unbound entries disabled
    const withDisableUnbound = registryRef.getCommandItems({
      disableUnbound: true,
    });
    expect(
      withDisableUnbound.find((i) => i.id === "bound")?.disabled,
    ).toBe(false);
    expect(
      withDisableUnbound.find((i) => i.id === "unbound")?.disabled,
    ).toBe(true);
    expect(
      withDisableUnbound.find((i) => i.id === "imperative-unbound")?.disabled,
    ).toBe(true);

    act(() => {
      unregisterImperative();
    });
  });

  it("reconciles ref-based listener targets across conditional mount, key replacement, and removal", () => {
    const onSingle = vi.fn();
    const onBatch = vi.fn();
    const onProvider = vi.fn();

    const batchSchema = defineHotkeys({
      batchAction: { keys: "mod+j", label: "Batch Action" },
    });

    function RefTargets({
      mode,
    }: {
      mode: "absent" | "first" | "second" | "removed";
    }) {
      const singleRef = React.useRef<HTMLDivElement>(null);
      const batchRef = React.useRef<HTMLDivElement>(null);
      const providerRef = React.useRef<HTMLDivElement>(null);

      useHotkey("mod+k", onSingle, { platform: "mac", target: singleRef });
      useRegisteredHotkeys(
        batchSchema,
        { batchAction: onBatch },
        { platform: "mac", target: batchRef },
      );

      function ProviderChild() {
        useHotkey("mod+l", onProvider);
        return null;
      }

      return (
        <div>
          {mode === "first" && (
            <>
              <div key="s1" ref={singleRef} data-testid="single-1" />
              <div key="b1" ref={batchRef} data-testid="batch-1" />
            </>
          )}
          {mode === "second" && (
            <>
              <div key="s2" ref={singleRef} data-testid="single-2" />
              <div key="b2" ref={batchRef} data-testid="batch-2" />
            </>
          )}
          <HotkeyProvider platform="mac" target={providerRef}>
            <ProviderChild />
            {mode === "first" && (
              <div key="p1" ref={providerRef} data-testid="provider-1" />
            )}
            {mode === "second" && (
              <div key="p2" ref={providerRef} data-testid="provider-2" />
            )}
          </HotkeyProvider>
        </div>
      );
    }

    // 1. Initially absent (refs are null)
    const { rerender } = render(<RefTargets mode="absent" />);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    fireEvent.keyDown(window, { key: "l", metaKey: true });
    expect(onSingle).toHaveBeenCalledTimes(0);
    expect(onBatch).toHaveBeenCalledTimes(0);
    expect(onProvider).toHaveBeenCalledTimes(0);

    // 2. Conditionally mounted -> listeners attach to first elements
    rerender(<RefTargets mode="first" />);
    const single1 = screen.getByTestId("single-1");
    const batch1 = screen.getByTestId("batch-1");
    const provider1 = screen.getByTestId("provider-1");

    fireEvent.keyDown(single1, { key: "k", metaKey: true });
    fireEvent.keyDown(batch1, { key: "j", metaKey: true });
    fireEvent.keyDown(provider1, { key: "l", metaKey: true });
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onProvider).toHaveBeenCalledTimes(1);

    // 3. Replaced via React key -> old elements stop receiving events, new elements receive them
    rerender(<RefTargets mode="second" />);
    const single2 = screen.getByTestId("single-2");
    const batch2 = screen.getByTestId("batch-2");
    const provider2 = screen.getByTestId("provider-2");

    // Dispatch on detached old elements must NOT fire
    fireEvent.keyDown(single1, { key: "k", metaKey: true });
    fireEvent.keyDown(batch1, { key: "j", metaKey: true });
    fireEvent.keyDown(provider1, { key: "l", metaKey: true });
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onProvider).toHaveBeenCalledTimes(1);

    // Dispatch on new elements MUST fire
    fireEvent.keyDown(single2, { key: "k", metaKey: true });
    fireEvent.keyDown(batch2, { key: "j", metaKey: true });
    fireEvent.keyDown(provider2, { key: "l", metaKey: true });
    expect(onSingle).toHaveBeenCalledTimes(2);
    expect(onBatch).toHaveBeenCalledTimes(2);
    expect(onProvider).toHaveBeenCalledTimes(2);

    // 4. Removed -> old element no longer receives events
    rerender(<RefTargets mode="removed" />);
    fireEvent.keyDown(single2, { key: "k", metaKey: true });
    fireEvent.keyDown(batch2, { key: "j", metaKey: true });
    fireEvent.keyDown(provider2, { key: "l", metaKey: true });
    expect(onSingle).toHaveBeenCalledTimes(2);
    expect(onBatch).toHaveBeenCalledTimes(2);
    expect(onProvider).toHaveBeenCalledTimes(2);
  });

  it("does not expose uncommitted handlers during a suspended React 19 transition", async () => {
    const seen: string[] = [];
    let resolvePending!: () => void;
    let isPending = false;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = () => {
        isPending = false;
        resolve();
      };
    });

    function SuspendableView({ version }: { version: string }) {
      if (version === "v2" && isPending) {
        throw pendingPromise;
      }
      return <span data-testid="ver">{version}</span>;
    }

    function ConcurrentHarness() {
      const [version, setVersion] = React.useState("v1");
      useHotkey("mod+k", () => {
        seen.push(version);
      });

      return (
        <div>
          <button
            onClick={() => {
              isPending = true;
              React.startTransition(() => {
                setVersion("v2");
              });
            }}
          >
            start-transition
          </button>
          <React.Suspense fallback={<div>loading</div>}>
            <SuspendableView version={version} />
          </React.Suspense>
        </div>
      );
    }

    render(
      <HotkeyProvider platform="mac">
        <ConcurrentHarness />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("ver").textContent).toBe("v1");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(seen).toEqual(["v1"]);

    // Trigger a concurrent transition to v2 that suspends before committing
    act(() => {
      fireEvent.click(screen.getByText("start-transition"));
    });

    // UI is still on v1; uncommitted v2 render must NOT have mutated handlerRef
    expect(screen.getByTestId("ver").textContent).toBe("v1");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(seen).toEqual(["v1", "v1"]);

    // Resolve the suspension so v2 commits
    await act(async () => {
      resolvePending();
      await pendingPromise;
    });
    expect(screen.getByTestId("ver").textContent).toBe("v2");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(seen).toEqual(["v1", "v1", "v2"]);
  });

  it("inherits provider behavior defaults and sequenceTimeoutMs for custom-target shortcuts", () => {
    vi.useFakeTimers();
    try {
      const providerSingle = vi.fn();
      const customSingle = vi.fn();
      const customBatch = vi.fn();
      const customOverride = vi.fn();

      const batchSchema = defineHotkeys({
        seq: { keys: "g then h", label: "Batch Seq" },
        key: { keys: "mod+j", label: "Batch Key" },
      });

      function Comparison() {
        const panelRef = React.useRef<HTMLDivElement>(null);

        useHotkey("mod+k", providerSingle);
        useHotkey("mod+k", customSingle, { target: panelRef });
        useHotkey("mod+m", customOverride, {
          target: panelRef,
          preventDefault: true,
        });
        useRegisteredHotkeys(
          batchSchema,
          { seq: customBatch, key: customBatch },
          { target: panelRef },
        );

        return (
          <div ref={panelRef} data-testid="panel">
            <input data-testid="panel-input" />
            <div
              contentEditable
              suppressContentEditableWarning
              data-testid="panel-ce"
            />
          </div>
        );
      }

      render(
        <HotkeyProvider
          platform="mac"
          preventDefault={false}
          stopPropagation={true}
          enableOnFormTags={true}
          enableOnContentEditable={true}
          allowRepeat={true}
          sequenceTimeoutMs={200}
        >
          <Comparison />
        </HotkeyProvider>,
      );

      const panel = screen.getByTestId("panel");
      const panelInput = screen.getByTestId("panel-input");
      const panelCe = screen.getByTestId("panel-ce");

      // preventDefault={false} & stopPropagation={true} & allowRepeat={true} & enableOnFormTags={true}
      const inputEvt = new KeyboardEvent("keydown", {
        key: "k",
        metaKey: true,
        repeat: true,
        cancelable: true,
        bubbles: true,
      });
      const stopSpy = vi.spyOn(inputEvt, "stopPropagation");
      panelInput.dispatchEvent(inputEvt);
      expect(customSingle).toHaveBeenCalledTimes(1);
      expect(inputEvt.defaultPrevented).toBe(false);
      expect(stopSpy).toHaveBeenCalledTimes(1);

      // enableOnContentEditable={true}
      fireEvent.keyDown(panelCe, { key: "j", metaKey: true, repeat: true });
      expect(customBatch).toHaveBeenCalledTimes(1);

      // Hook-level override (preventDefault: true) takes precedence over provider (false)
      const overrideEvt = new KeyboardEvent("keydown", {
        key: "m",
        metaKey: true,
        cancelable: true,
        bubbles: true,
      });
      panel.dispatchEvent(overrideEvt);
      expect(customOverride).toHaveBeenCalledTimes(1);
      expect(overrideEvt.defaultPrevented).toBe(true);

      // sequenceTimeoutMs={200} from provider applies to custom-target sequences
      fireEvent.keyDown(panel, { key: "g" });
      vi.advanceTimersByTime(250);
      fireEvent.keyDown(panel, { key: "h" });
      expect(customBatch).toHaveBeenCalledTimes(1); // timed out!

      fireEvent.keyDown(panel, { key: "g" });
      vi.advanceTimersByTime(100);
      fireEvent.keyDown(panel, { key: "h" });
      expect(customBatch).toHaveBeenCalledTimes(2); // completed within 200ms!
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears stale sequence progress when a single-step alias fires (g -> x -> h)", () => {
    for (const order of [
      ["x", "g then h"] as const,
      ["g then h", "x"] as const,
    ]) {
      // 1. Standalone useHotkey
      const onStandalone = vi.fn();
      function StandaloneComp() {
        useHotkey(order, onStandalone, { platform: "mac" });
        return null;
      }
      const r1 = render(<StandaloneComp />);
      fireEvent.keyDown(window, { key: "g" });
      fireEvent.keyDown(window, { key: "x" });
      fireEvent.keyDown(window, { key: "h" });
      expect(onStandalone).toHaveBeenCalledTimes(1);
      r1.unmount();

      // 2. Provider-backed useHotkey
      const onProvider = vi.fn();
      function ProviderComp() {
        useHotkey(order, onProvider);
        return null;
      }
      const r2 = render(
        <HotkeyProvider platform="mac">
          <ProviderComp />
        </HotkeyProvider>,
      );
      fireEvent.keyDown(window, { key: "g" });
      fireEvent.keyDown(window, { key: "x" });
      fireEvent.keyDown(window, { key: "h" });
      expect(onProvider).toHaveBeenCalledTimes(1);
      r2.unmount();

      // 3. Standalone useRegisteredHotkeys
      const onBatch = vi.fn();
      const schema = defineHotkeys({
        act: { keys: order, label: "Act" },
      });
      function BatchComp() {
        useRegisteredHotkeys(schema, { act: onBatch }, { platform: "mac" });
        return null;
      }
      const r3 = render(<BatchComp />);
      fireEvent.keyDown(window, { key: "g" });
      fireEvent.keyDown(window, { key: "x" });
      fireEvent.keyDown(window, { key: "h" });
      expect(onBatch).toHaveBeenCalledTimes(1);
      r3.unmount();
    }
  });

  it("resets pending sequences across provider enabled and scope transitions", () => {
    const onProviderSeq = vi.fn();
    const onCustomSeq = vi.fn();

    function SeqApp() {
      const ref = React.useRef<HTMLDivElement>(null);
      useHotkey("g then h", onProviderSeq);
      useHotkey("g then h", onCustomSeq, { target: ref });
      return <div ref={ref} data-testid="seq-panel" />;
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac" enabled={true} activeScopes={["global"]}>
        <SeqApp />
      </HotkeyProvider>,
    );

    const panel = screen.getByTestId("seq-panel");

    // 1. Toggle enabled: false -> true between 'g' and 'h'
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(panel, { key: "g" });
    rerender(
      <HotkeyProvider platform="mac" enabled={false} activeScopes={["global"]}>
        <SeqApp />
      </HotkeyProvider>,
    );
    rerender(
      <HotkeyProvider platform="mac" enabled={true} activeScopes={["global"]}>
        <SeqApp />
      </HotkeyProvider>,
    );
    fireEvent.keyDown(window, { key: "h" });
    fireEvent.keyDown(panel, { key: "h" });
    expect(onProviderSeq).toHaveBeenCalledTimes(0);
    expect(onCustomSeq).toHaveBeenCalledTimes(0);

    // 2. Toggle activeScopes: ["global"] -> ["modal"] -> ["global"] between 'g' and 'h'
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(panel, { key: "g" });
    rerender(
      <HotkeyProvider platform="mac" enabled={true} activeScopes={["modal"]}>
        <SeqApp />
      </HotkeyProvider>,
    );
    rerender(
      <HotkeyProvider platform="mac" enabled={true} activeScopes={["global"]}>
        <SeqApp />
      </HotkeyProvider>,
    );
    fireEvent.keyDown(window, { key: "h" });
    fireEvent.keyDown(panel, { key: "h" });
    expect(onProviderSeq).toHaveBeenCalledTimes(0);
    expect(onCustomSeq).toHaveBeenCalledTimes(0);

    // 3. Normal uninterrupted sequence still works
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "h" });
    expect(onProviderSeq).toHaveBeenCalledTimes(1);
  });

  it("snapshots registrations before dispatch so handlers registering another shortcut do not run on the same keydown", () => {
    const firstHandler = vi.fn();
    const secondHandler = vi.fn();
    let registry!: ReturnType<typeof useHotkeyRegistry>;

    function Harness() {
      registry = useHotkeyRegistry();
      useHotkey("mod+k", () => {
        firstHandler();
        registry.register({
          id: "dynamic",
          keys: "mod+k",
          label: "Dynamic",
          handler: secondHandler,
        });
      });
      return null;
    }

    render(
      <HotkeyProvider platform="mac">
        <Harness />
      </HotkeyProvider>,
    );

    // First keydown: only firstHandler runs; newly registered secondHandler must NOT fire yet
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(firstHandler).toHaveBeenCalledTimes(1);
    expect(secondHandler).toHaveBeenCalledTimes(0);

    // Second keydown: now secondHandler runs once
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(firstHandler).toHaveBeenCalledTimes(2);
    expect(secondHandler).toHaveBeenCalledTimes(1);
  });

  it("publishes one snapshot per registration batch and one per cleanup batch while reusing unchanged entries", () => {
    const batchDefs = defineHotkeys(
      Array.from({ length: 50 }, (_, i) => ({
        id: `cmd_${i}`,
        keys: `mod+${i % 10}`,
        label: `Command ${i}`,
      })),
    );
    const batchHandlers = Object.fromEntries(
      batchDefs.ids.map((id) => [id, () => {}]),
    );

    const observedSnapshots: Array<
      ReturnType<typeof useHotkeyRegistry>["hotkeys"]
    > = [];

    function Observer() {
      const { hotkeys } = useHotkeyRegistry();
      observedSnapshots.push(hotkeys);
      return <span data-testid="obs-count">{hotkeys.length}</span>;
    }

    function StaticEntry() {
      useHotkey("alt+z", () => {}, { id: "static", label: "Static" });
      return null;
    }

    function BatchEntries() {
      useRegisteredHotkeys(batchDefs, batchHandlers);
      return null;
    }

    const { rerender } = render(
      <HotkeyProvider platform="mac">
        <StaticEntry />
        <Observer />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("obs-count").textContent).toBe("1");
    const staticEntryBefore = observedSnapshots[observedSnapshots.length - 1]![0]!;

    // Mount 50 hotkeys in one batch -> expect ONE snapshot publication (not 50)
    const countBeforeMount = observedSnapshots.length;
    rerender(
      <HotkeyProvider platform="mac">
        <StaticEntry />
        <BatchEntries />
        <Observer />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("obs-count").textContent).toBe("51");
    const newSnapshotsOnMount = observedSnapshots.slice(countBeforeMount);
    // At most 2 renders: 1 for rerender + 1 for the single batch snapshot commit
    const distinctLengthsOnMount = new Set(
      newSnapshotsOnMount.map((s) => s.length),
    );
    expect(distinctLengthsOnMount).toEqual(new Set([1, 51]));

    // Unchanged static entry reference is reused in the new snapshot
    const staticEntryAfter = observedSnapshots[observedSnapshots.length - 1]!.find(
      (h) => h.id === "static",
    );
    expect(staticEntryAfter).toBe(staticEntryBefore);

    // Unmount all 50 hotkeys in one batch -> expect ONE snapshot publication (not 50)
    const countBeforeUnmount = observedSnapshots.length;
    rerender(
      <HotkeyProvider platform="mac">
        <StaticEntry />
        <Observer />
      </HotkeyProvider>,
    );

    expect(screen.getByTestId("obs-count").textContent).toBe("1");
    const newSnapshotsOnUnmount = observedSnapshots.slice(countBeforeUnmount);
    const distinctLengthsOnUnmount = new Set(
      newSnapshotsOnUnmount.map((s) => s.length),
    );
    expect(distinctLengthsOnUnmount).toEqual(new Set([51, 1]));
  });
});

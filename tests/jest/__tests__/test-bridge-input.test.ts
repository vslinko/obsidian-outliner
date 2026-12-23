import Bridge from "../../../src/ObsidianOutlinerPluginWithTests";

jest.mock("obsidian", () => ({ MarkdownView: class {}, Modal: class {} }), {
  virtual: true,
});
jest.mock("../../../src/ObsidianOutlinerPlugin", () => ({
  __esModule: true,
  default: class {},
}));
jest.mock("../../../src/editor", () => ({
  MyEditor: jest.fn().mockImplementation((editor) => ({ view: editor.cm })),
}));

// A real cancelable Event with the modern keyboard fields supplied by the
// selected document's constructor. No compatibility keyboard properties.
class TestKeyboardEvent extends Event {
  constructor(type: string, init: KeyboardEventInit) {
    const { bubbles, cancelable, ...keys } = init;
    super(type, { bubbles, cancelable });
    Object.assign(this, keys);
  }
}

function fixture(popout = false) {
  const mainDocument = {};
  const doc = {
    documentElement: { dataset: {} },
    defaultView: { KeyboardEvent: TestKeyboardEvent, focus: jest.fn() },
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: popout ? mainDocument : doc,
  });
  const view = {
    dom: { ownerDocument: doc, isConnected: true },
    focus: jest.fn(),
  };
  const editor = { view, triggerOnKeyDown: jest.fn() };
  const bridge = Object.create(Bridge.prototype) as Bridge;
  Object.assign(bridge, { editor });
  return { bridge, doc, view, editor };
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("test bridge modern keyboard events", () => {
  test.each([
    ["Enter", "Enter", "Enter", {}],
    ["Shift-ArrowDown", "ArrowDown", "ArrowDown", { shiftKey: true }],
    ["Ctrl-KeyA", "a", "KeyA", { ctrlKey: true }],
    ["Cmd-Alt-KeyZ", "z", "KeyZ", { metaKey: true, altKey: true }],
  ])("%s reaches the CodeMirror editor scope", (keys, key, code, modifiers) => {
    const { bridge, editor } = fixture(true);
    bridge.simulateKeydown(keys);
    expect(editor.triggerOnKeyDown).toHaveBeenCalledTimes(1);
    const event = editor.triggerOnKeyDown.mock.calls[0][0];
    expect(event).toBeInstanceOf(TestKeyboardEvent);
    expect(event).toMatchObject({
      key,
      code,
      bubbles: true,
      cancelable: true,
      ...modifiers,
    });
    event.preventDefault();
    expect(event.defaultPrevented).toBe(true);
  });

  test("rejects unknown keys before invoking the editor", () => {
    const { bridge, editor } = fixture();
    expect(() => bridge.simulateKeydown("KeyQ")).toThrow("Unknown key: KeyQ");
    expect(editor.triggerOnKeyDown).not.toHaveBeenCalled();
  });

  test.each([false, true])(
    "native input focuses and marks selected popout=%s",
    (popout) => {
      const { bridge, doc, view } = fixture(popout);
      const window = popout ? "popout" : "main";
      expect(bridge.getNativeInputTarget()).toEqual({ window });
      expect(doc.documentElement.dataset).toEqual({
        outlinerTestWindow: window,
      });
      expect(doc.defaultView.focus).toHaveBeenCalledTimes(1);
      expect(view.focus).toHaveBeenCalledTimes(1);
    },
  );
});

describe("test editor preparation", () => {
  test("opens a supported leaf and waits for the matching Markdown editor", async () => {
    const { bridge, view } = fixture();
    const file = { path: "test.md" };
    const leaf = { openFile: jest.fn().mockResolvedValue(undefined) };
    const workspace = {
      getLeaf: jest.fn().mockReturnValue(leaf),
      getActiveViewOfType: jest
        .fn()
        .mockReturnValueOnce(null)
        .mockReturnValue({ leaf, file, editor: { cm: view } }),
    };
    const vault = { getMarkdownFiles: () => [file] };
    Object.assign(bridge, { app: { workspace, vault } });
    jest.spyOn(bridge, "wait").mockResolvedValue(undefined);
    await bridge.prepareForTests();
    expect(workspace.getLeaf).toHaveBeenCalledWith(false);
    expect(leaf.openFile).toHaveBeenCalledWith(file, { active: true });
    expect(workspace.getActiveViewOfType).toHaveBeenCalledTimes(2);
    expect(view.focus).toHaveBeenCalledTimes(1);
  });

  test("reports an explicit readiness error instead of dereferencing a missing view", async () => {
    const { bridge } = fixture();
    const file = { path: "test.md" };
    const workspace = {
      getLeaf: () => ({ openFile: jest.fn().mockResolvedValue(undefined) }),
      getActiveViewOfType: (): null => null,
    };
    Object.assign(bridge, {
      app: { workspace, vault: { getMarkdownFiles: () => [file] } },
    });
    const now = jest
      .spyOn(Date, "now")
      .mockReturnValueOnce(0)
      .mockReturnValue(10001);
    jest.spyOn(bridge, "wait").mockResolvedValue(undefined);
    try {
      await expect(bridge.prepareForTests()).rejects.toThrow(
        "Test Markdown editor did not become ready after opening test.md",
      );
    } finally {
      now.mockRestore();
    }
  });
});

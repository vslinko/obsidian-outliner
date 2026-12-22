import { Editor, KeymapEventHandler, Plugin, Scope } from "obsidian";

import { MyEditor } from "../../editor";
import { createEditorCallback } from "../../utils/createEditorCallback";
import { EditorCommandEvents } from "../EditorCommandEvents";

const mockEditor = {
  isEventFromEditor: jest.fn<boolean, [KeyboardEvent]>(),
  triggerOnKeyDown: jest.fn<void, [KeyboardEvent]>(),
};
jest.mock("../../editor", () => ({
  MyEditor: jest.fn().mockImplementation(() => mockEditor),
}));

type Handler = KeymapEventHandler & { func: (event: KeyboardEvent) => void };
class TestScope {
  keys: Handler[] = [];
  register(_modifiers: null, _key: null, func: Handler["func"]) {
    const handler = { scope: this as unknown as Scope, func } as Handler;
    this.keys.push(handler);
    return handler;
  }
  unregister(handler: Handler) {
    const index = this.keys.indexOf(handler);
    if (index >= 0) this.keys.splice(index, 1);
  }
}

function setup() {
  const scope = new TestScope();
  const plugin = { app: { scope } } as unknown as Plugin;
  return { scope, events: new EditorCommandEvents(plugin) };
}

function key() {
  return { eventPhase: 1 } as KeyboardEvent;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockEditor.isEventFromEditor.mockReturnValue(true);
});

test("observer precedes existing hotkeys without reordering or consuming them; unload removes only itself", async () => {
  const { scope, events } = setup();
  const first = scope.register(null, null, jest.fn());
  const second = scope.register(null, null, jest.fn());
  await events.load();
  expect(scope.keys.slice(1)).toEqual([first, second]);
  expect(scope.keys[0].func(key())).toBeUndefined();
  await events.unload();
  await events.unload();
  expect(scope.keys).toEqual([first, second]);
  expect(events.consume(mockEditor as unknown as MyEditor)).toBeNull();
});

test("an unhandled command forwards its matching dispatch event exactly once", async () => {
  const { scope, events } = setup();
  await events.load();
  const event = key();
  const callback = createEditorCallback(() => false, events);
  scope.keys[0].func(event);
  callback({} as Editor);
  callback({} as Editor);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledTimes(1);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledWith(event);
});

test("handled commands consume the event, so a later command cannot forward it", async () => {
  const { scope, events } = setup();
  await events.load();
  scope.keys[0].func(key());
  createEditorCallback(() => true, events)({} as Editor);
  createEditorCallback(() => false, events)({} as Editor);
  expect(mockEditor.triggerOnKeyDown).not.toHaveBeenCalled();
});

test("completed dispatch, another editor/window and calls without keys never replay a key", async () => {
  const { scope, events } = setup();
  await events.load();
  const callback = createEditorCallback(() => false, events);
  callback({} as Editor);
  scope.keys[0].func({ eventPhase: 0 } as KeyboardEvent);
  callback({} as Editor);
  scope.keys[0].func(key());
  mockEditor.isEventFromEditor.mockReturnValue(false);
  callback({} as Editor);
  mockEditor.isEventFromEditor.mockReturnValue(true);
  callback({} as Editor);
  expect(mockEditor.triggerOnKeyDown).not.toHaveBeenCalled();
});

test("a nested dispatch cannot replace the outer command's locally captured event", async () => {
  const { scope, events } = setup();
  await events.load();
  const outer = key();
  const inner = key();
  scope.keys[0].func(outer);
  createEditorCallback(() => {
    scope.keys[0].func(inner);
    createEditorCallback(() => true, events)({} as Editor);
    return false;
  }, events)({} as Editor);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledTimes(1);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledWith(outer);
});

test("microtask cleanup releases the captured event", async () => {
  const { scope, events } = setup();
  await events.load();
  scope.keys[0].func(key());
  await Promise.resolve();
  expect(events.consume(mockEditor as unknown as MyEditor)).toBeNull();
});

test("an unsupported Scope fails explicitly, without leaving a registered observer", async () => {
  const plugin = { app: { scope: {} } } as unknown as Plugin;
  await expect(new EditorCommandEvents(plugin).load()).rejects.toThrow(
    "Unsupported Obsidian Scope",
  );
  const scope = {
    keys: [] as Handler[],
    register: jest.fn(() => ({})),
    unregister: jest.fn(),
  };
  await expect(
    new EditorCommandEvents({ app: { scope } } as unknown as Plugin).load(),
  ).rejects.toThrow("command observer not registered");
  expect(scope.unregister).toHaveBeenCalledTimes(1);
});

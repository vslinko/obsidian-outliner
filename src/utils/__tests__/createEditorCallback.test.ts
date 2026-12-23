import { Editor } from "obsidian";

import { createEditorCallback } from "../createEditorCallback";

const mockEditor = {
  isEventFromEditor: jest.fn(),
  triggerOnKeyDown: jest.fn(),
};

jest.mock("../../editor", () => ({
  MyEditor: jest.fn(() => mockEditor),
}));

const editor = {} as Editor;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {},
  });
});

afterAll(() => {
  if (originalWindow) {
    Object.defineProperty(globalThis, "window", originalWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

function setEvent(type = "keydown") {
  const event = { type } as Event;
  Object.defineProperty(window, "event", { configurable: true, value: event });
  return event;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockEditor.isEventFromEditor.mockReturnValue(true);
  Object.defineProperty(window, "event", {
    configurable: true,
    value: undefined,
  });
});

test("forwards the exact editor keydown once when the command is unhandled", () => {
  const event = setEvent();
  const operation = jest.fn(() => false);
  const callback = createEditorCallback(operation);
  callback(editor);
  callback(editor);
  expect(operation).toHaveBeenNthCalledWith(1, mockEditor);
  expect(operation).toHaveBeenCalledTimes(2);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledTimes(1);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledWith(event);
});

test("a handled command consumes the event without native fallback", () => {
  setEvent();
  createEditorCallback(() => true)(editor);
  createEditorCallback(() => false)(editor);
  expect(mockEditor.triggerOnKeyDown).not.toHaveBeenCalled();
});

test("does not forward palette, search input, or another editor keydowns", () => {
  const event = setEvent();
  mockEditor.isEventFromEditor.mockReturnValue(false);
  createEditorCallback(() => false)(editor);
  expect(mockEditor.isEventFromEditor).toHaveBeenCalledWith(event);
  expect(mockEditor.triggerOnKeyDown).not.toHaveBeenCalled();
});

test("programmatic commands and mouse events do not simulate keyboard input", () => {
  const callback = createEditorCallback(() => false);
  callback(editor);
  setEvent("click");
  callback(editor);
  expect(mockEditor.isEventFromEditor).not.toHaveBeenCalled();
  expect(mockEditor.triggerOnKeyDown).not.toHaveBeenCalled();
});

test("consumes before invoking an operation that invokes another command", () => {
  const event = setEvent();
  createEditorCallback(() => {
    createEditorCallback(() => false)(editor);
    return false;
  })(editor);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledTimes(1);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenCalledWith(event);
});

test("a later keydown can fall back independently", () => {
  const callback = createEditorCallback(() => false);
  const first = setEvent();
  callback(editor);
  const second = setEvent();
  callback(editor);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenNthCalledWith(1, first);
  expect(mockEditor.triggerOnKeyDown).toHaveBeenNthCalledWith(2, second);
});

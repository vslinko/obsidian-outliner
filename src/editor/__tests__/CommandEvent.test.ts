import { Editor } from "obsidian";

import { MyEditor } from "..";

jest.mock("obsidian", () => ({ editorInfoField: {} }), { virtual: true });

function setup() {
  const content = { contains: jest.fn<boolean, [Node]>() };
  const editor = new MyEditor({
    cm: { contentDOM: content },
  } as unknown as Editor);
  const event = (path: unknown[], target: unknown) =>
    ({ composedPath: () => path, target }) as unknown as KeyboardEvent;
  return { content, editor, event };
}

test("matches an editor on the original dispatch path", () => {
  const { content, editor, event } = setup();
  expect(editor.isEventFromEditor(event([content], null))).toBe(true);
});

test("matches a relayed pop-out target even when its path is the main window", () => {
  const { content, editor, event } = setup();
  const popoutNode = { nodeType: 1 } as Node;
  content.contains.mockReturnValue(true);
  expect(editor.isEventFromEditor(event([{}], popoutNode))).toBe(true);
  expect(content.contains).toHaveBeenCalledWith(popoutNode);
});

test("rejects another editor/document and non-Node targets without instanceof", () => {
  const { content, editor, event } = setup();
  content.contains.mockReturnValue(false);
  expect(editor.isEventFromEditor(event([], { nodeType: 1 }))).toBe(false);
  expect(editor.isEventFromEditor(event([], null))).toBe(false);
  expect(editor.isEventFromEditor(event([], {}))).toBe(false);
  expect(content.contains).toHaveBeenCalledTimes(1);
});

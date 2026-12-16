import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";
import { MoveCursorToPreviousUnfoldedLine } from "../MoveCursorToPreviousUnfoldedLine";

test("should move cursor to end of previous note line in the same list", () => {
  const root = makeRoot({
    editor: makeEditor({
      text: "- item 1\n  note for item 1\n  more notes\n- item 2\n",
      cursor: { line: 2, ch: 2 },
    }),
    settings: makeSettings(),
  });

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(true);
  expect(op.shouldUpdate()).toBe(true);
  expect(root.getCursor().line).toBe(1);
  expect(root.getCursor().ch).toBe(17);
});

test.each(["[ ]", "[x]"])(
  "should move cursor from note line to end of %s checkbox item",
  (checkbox) => {
    const settings = makeSettings();
    settings.keepCursorWithinContent = "bullet-and-checkbox";
    const root = makeRoot({
      editor: makeEditor({
        text: `- ${checkbox} task\n  note\n`,
        cursor: { line: 1, ch: 2 },
      }),
      settings,
    });
    expect(root.getListUnderCursor().getCheckboxLength()).toBe(4);

    const op = new MoveCursorToPreviousUnfoldedLine(root);
    op.perform();

    expect(op.shouldStopPropagation()).toBe(true);
    expect(op.shouldUpdate()).toBe(true);
    expect(root.getCursor()).toEqual({ line: 0, ch: 10 });
  },
);

test("should move cursor to end of previous list item", () => {
  const root = makeRoot({
    editor: makeEditor({
      text: "- item 1\n- item 2\n- item 3\n",
      cursor: { line: 1, ch: 2 },
    }),
    settings: makeSettings(),
  });

  // Make sure cursor is at content start + checkbox length
  root.getListUnderCursor().getCheckboxLength = () => 0;

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(true);
  expect(op.shouldUpdate()).toBe(true);
  expect(root.getCursor().line).toBe(0);
  expect(root.getCursor().ch).toBe(8);
});

test("should move cursor to end of first line in previous folded list", () => {
  const editor = makeEditor({
    text: "- item 1\n  - item 1.1\n  - item 1.2\n- item 2\n",
    cursor: { line: 3, ch: 2 },
    getAllFoldedLines: () => [0],
  });

  const root = makeRoot({
    editor,
    settings: makeSettings(),
  });

  // Setup previous list as folded
  const prevList = root.getListUnderLine(0);
  prevList.isFolded = () => true;

  const foldRoot = prevList;
  foldRoot.getLinesInfo = () => [
    {
      text: "- item 1",
      from: { line: 0, ch: 0 },
      to: { line: 0, ch: 8 },
    },
  ];

  prevList.getTopFoldRoot = () => foldRoot;

  // Setup current list for correct cursor check
  root.getListUnderCursor().getCheckboxLength = () => 0;

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(true);
  expect(op.shouldUpdate()).toBe(true);
  expect(root.getCursor().line).toBe(0);
  expect(root.getCursor().ch).toBe(8);
});

test("should do nothing when cursor is not at the beginning of content", () => {
  const root = makeRoot({
    editor: makeEditor({
      text: "- item 1\n- item 2\n- item 3\n",
      cursor: { line: 1, ch: 5 },
    }),
    settings: makeSettings(),
  });

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(false);
  expect(op.shouldUpdate()).toBe(false);
  expect(root.getCursor().line).toBe(1);
  expect(root.getCursor().ch).toBe(5);
});

test("should do nothing when there is no previous line", () => {
  const root = makeRoot({
    editor: makeEditor({
      text: "- item 1\n- item 2\n- item 3\n",
      cursor: { line: 0, ch: 2 },
    }),
    settings: makeSettings(),
  });

  root.getListUnderCursor().getCheckboxLength = () => 0;

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(false);
  expect(op.shouldUpdate()).toBe(false);
  expect(root.getCursor().line).toBe(0);
  expect(root.getCursor().ch).toBe(2);
});

describe("first item of a list", () => {
  const getLineEnd = (text: string) => (line: number) => ({
    line,
    ch: text.split("\n")[line].length,
  });

  const makeFirstItemRoot = (
    text: string,
    cursor: { line: number; ch: number },
    mode: "bullet-only" | "bullet-and-checkbox" = "bullet-and-checkbox",
  ) => {
    const settings = makeSettings();
    settings.keepCursorWithinContent = mode;
    return makeRoot({ editor: makeEditor({ text, cursor }), settings });
  };

  test.each([
    {
      name: "a paragraph",
      text: "Previous paragraph\n- item 1\n- item 2\n",
      cursor: { line: 1, ch: 2 },
      mode: "bullet-and-checkbox" as const,
      expected: { line: 0, ch: 18 },
    },
    {
      name: "a blank line",
      text: "Previous paragraph\n\n- item 1\n- item 2\n",
      cursor: { line: 2, ch: 2 },
      mode: "bullet-and-checkbox" as const,
      expected: { line: 1, ch: 0 },
    },
    {
      name: "a paragraph (unchecked box, content start after the checkbox)",
      text: "Previous paragraph\n- [ ] item 1\n",
      cursor: { line: 1, ch: 6 },
      mode: "bullet-and-checkbox" as const,
      expected: { line: 0, ch: 18 },
    },
    {
      name: "a paragraph (checked box, content start after the checkbox)",
      text: "Previous paragraph\n- [x] item 1\n",
      cursor: { line: 1, ch: 6 },
      mode: "bullet-and-checkbox" as const,
      expected: { line: 0, ch: 18 },
    },
    {
      name: "a paragraph (checkbox item, bullet-only mode)",
      text: "Previous paragraph\n- [ ] item 1\n",
      cursor: { line: 1, ch: 2 },
      mode: "bullet-only" as const,
      expected: { line: 0, ch: 18 },
    },
  ])("should move cursor to the end of $name above the list", (c) => {
    const root = makeFirstItemRoot(c.text, c.cursor, c.mode);

    const op = new MoveCursorToPreviousUnfoldedLine(root, getLineEnd(c.text));
    op.perform();

    expect(op.shouldStopPropagation()).toBe(true);
    expect(op.shouldUpdate()).toBe(true);
    expect(root.getCursor()).toEqual(c.expected);
  });

  test("should do nothing at the start of the document", () => {
    const text = "- item 1\n- item 2\n";
    const root = makeFirstItemRoot(text, { line: 0, ch: 2 });

    const op = new MoveCursorToPreviousUnfoldedLine(root, getLineEnd(text));
    op.perform();

    expect(op.shouldStopPropagation()).toBe(false);
    expect(op.shouldUpdate()).toBe(false);
    expect(root.getCursor()).toEqual({ line: 0, ch: 2 });
  });

  test("should do nothing without a line end provider", () => {
    const root = makeFirstItemRoot("Previous paragraph\n- item 1\n", {
      line: 1,
      ch: 2,
    });

    const op = new MoveCursorToPreviousUnfoldedLine(root);
    op.perform();

    expect(op.shouldStopPropagation()).toBe(false);
    expect(op.shouldUpdate()).toBe(false);
    expect(root.getCursor()).toEqual({ line: 1, ch: 2 });
  });
});

test("should do nothing when there are multiple selections", () => {
  const editor = makeEditor({
    text: "- item 1\n- item 2\n- item 3\n",
    cursor: { line: 1, ch: 2 },
  });

  // Mock multiple selections
  editor.listSelections = () => [
    { anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } },
    { anchor: { line: 1, ch: 2 }, head: { line: 1, ch: 2 } },
  ];

  const root = makeRoot({
    editor,
    settings: makeSettings(),
  });

  root.getListUnderCursor().getCheckboxLength = () => 0;

  const op = new MoveCursorToPreviousUnfoldedLine(root);
  op.perform();

  expect(op.shouldStopPropagation()).toBe(false);
  expect(op.shouldUpdate()).toBe(false);
});

import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";
import { OutdentList } from "../OutdentList";

describe("OutdentList operation", () => {
  test("should outdent a list item to its parent's level", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- parent\n  - child\n    - grandchild\n",
        cursor: { line: 2, ch: 9 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe("- parent\n  - child\n  - grandchild");
    expect(root.getCursor().line).toBe(2);
    expect(root.getCursor().ch).toBe(7); // cursor moves back by the indent difference
  });

  test("should outdent a list item with its children", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- parent\n  - child\n    - grandchild\n      - great-grandchild\n",
        cursor: { line: 2, ch: 9 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe(
      "- parent\n  - child\n  - grandchild\n    - great-grandchild",
    );
    expect(root.getCursor().line).toBe(2);
    expect(root.getCursor().ch).toBe(7);
  });

  test("should not outdent a list item at the root level", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 1, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe("- item 1\n- item 2\n- item 3");
    expect(root.getCursor().line).toBe(1);
    expect(root.getCursor().ch).toBe(5);
    expect(op.shouldUpdate()).toBe(false);
  });

  test("should recalculate numeric bullets after outdention", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "1. parent\n   1. child\n   2. second child\n      1. grandchild\n",
        cursor: { line: 3, ch: 11 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    // The numeric bullet for the outdented item should be adjusted
    const result = root.print();
    const lines = result.split("\n");
    expect(lines[3].trim()).toMatch(/^3\. grandchild$/);
  });

  test("should do nothing if there are multiple selections", () => {
    const editor = makeEditor({
      text: "- parent\n  - child\n    - grandchild\n",
      cursor: { line: 2, ch: 9 },
    });

    // Mock multiple selections
    editor.listSelections = () => [
      { anchor: { line: 1, ch: 3 }, head: { line: 1, ch: 3 } },
      { anchor: { line: 2, ch: 9 }, head: { line: 2, ch: 9 } },
    ];

    const root = makeRoot({
      editor,
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe("- parent\n  - child\n    - grandchild");
    expect(op.shouldStopPropagation()).toBe(false);
    expect(op.shouldUpdate()).toBe(false);
  });

  test("should stop propagation and update editor when successful", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- parent\n  - child\n    - grandchild\n",
        cursor: { line: 2, ch: 9 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(op.shouldStopPropagation()).toBe(true);
    expect(op.shouldUpdate()).toBe(true);
  });

  test("should outdent a child to the leading-whitespace root level without stripping root indent", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: " - parent\n     - child\n",
        cursor: { line: 1, ch: 9 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe(" - parent\n - child");
    expect(root.getCursor()).toEqual({ line: 1, ch: 5 });
    expect(op.shouldUpdate()).toBe(true);
  });

  test("should not outdent a leading-whitespace root item", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: " - item 1\n - item 2\n",
        cursor: { line: 1, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe(" - item 1\n - item 2");
    expect(root.getCursor()).toEqual({ line: 1, ch: 5 });
    expect(op.shouldUpdate()).toBe(false);
  });

  test("should outdent a child and descendants inside a callout box (#611)", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: [
          "> [!note]",
          "> - Before",
          "> - Parent",
          ">     - Child",
          ">         - Grandchild",
          "> - Sibling",
        ].join("\n"),
        cursor: { line: 3, ch: ">     - Child".length },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe(
      [
        "> - Before",
        "> - Parent",
        "> - Child",
        ">     - Grandchild",
        "> - Sibling",
      ].join("\n"),
    );
    expect(root.getCursor()).toEqual({ line: 3, ch: "> - Child".length });
    expect(op.shouldUpdate()).toBe(true);
    expect(op.shouldStopPropagation()).toBe(true);
  });

  test("should not strip the blockquote prefix when outdenting a top-level callout item (#611)", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "> [!note]\n> - Before\n> - Parent\n",
        cursor: { line: 2, ch: "> - Parent".length },
      }),
      settings: makeSettings(),
    });

    const op = new OutdentList(root);
    op.perform();

    expect(root.print()).toBe("> - Before\n> - Parent");
    expect(root.getCursor()).toEqual({ line: 2, ch: "> - Parent".length });
    expect(op.shouldUpdate()).toBe(false);
  });
});

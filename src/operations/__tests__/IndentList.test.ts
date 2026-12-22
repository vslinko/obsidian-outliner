import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";
import { IndentList } from "../IndentList";

describe("IndentList operation", () => {
  test("should indent a list item under the previous sibling", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe("- item 1\n- item 2\n  - item 3");
    expect(root.getCursor().line).toBe(2);
    expect(root.getCursor().ch).toBe(7); // cursor moved by indent length
  });

  test("should not indent a list item if it has no previous sibling", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 0, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe("- item 1\n- item 2\n- item 3");
    expect(root.getCursor().line).toBe(0);
    expect(root.getCursor().ch).toBe(5); // cursor should remain unchanged
  });

  test("should indent a list item with its children", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n  - item 3.1\n  - item 3.2\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe(
      "- item 1\n- item 2\n  - item 3\n    - item 3.1\n    - item 3.2",
    );
    expect(root.getCursor().line).toBe(2);
    expect(root.getCursor().ch).toBe(7);
  });

  test("should recalculate numeric bullets after indentation", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "1. item 1\n2. item 2\n3. item 3\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    // Instead of checking the exact string, check for the key aspects we care about
    const result = root.print();
    expect(result).toContain("1. item 1");
    expect(result).toContain("2. item 2");

    // Check that the third line is indented and has a numeric bullet "1."
    const lines = result.split("\n");
    expect(lines.length).toBe(3);
    expect(lines[2].trim()).toBe("1. item 3");
    expect(lines[2]).toMatch(/^\s+1\. item 3$/); // Contains whitespace + "1. item 3"
  });

  test("should use indent from an existing child of the previous sibling", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n  - item 1.1\n- item 2\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "    "); // Different default indent
    op.perform();

    expect(root.print()).toBe("- item 1\n  - item 1.1\n  - item 2");
    expect(root.getCursor().line).toBe(2);
    expect(root.getCursor().ch).toBe(7); // Uses the "  " indent from item 1.1, not the default
  });

  test("should do nothing if there are multiple selections", () => {
    const editor = makeEditor({
      text: "- item 1\n- item 2\n- item 3\n",
      cursor: { line: 2, ch: 5 },
    });

    // Mock multiple selections
    editor.listSelections = () => [
      { anchor: { line: 1, ch: 3 }, head: { line: 1, ch: 3 } },
      { anchor: { line: 2, ch: 5 }, head: { line: 2, ch: 5 } },
    ];

    const root = makeRoot({
      editor,
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe("- item 1\n- item 2\n- item 3");
    expect(op.shouldStopPropagation()).toBe(false);
    expect(op.shouldUpdate()).toBe(false);
  });

  test("should stop propagation and update editor when successful", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(op.shouldStopPropagation()).toBe(true);
    expect(op.shouldUpdate()).toBe(true);
  });

  test("should indent properly when the list has complex nested structure", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n  - item 1.1\n  - item 1.2\n- item 2\n  - item 2.1\n- item 3\n",
        cursor: { line: 5, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe(
      "- item 1\n  - item 1.1\n  - item 1.2\n- item 2\n  - item 2.1\n  - item 3",
    );
  });

  test("should use defaultIndentChars when indenting a leading-whitespace root item without children", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: " - item 1\n - item 2\n",
        cursor: { line: 1, ch: 6 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe(" - item 1\n   - item 2");
    expect(root.getCursor()).toEqual({ line: 1, ch: 8 });
  });

  test("should use relative child indent step when indenting a leading-whitespace root item with children", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: " - item 1\n - item 2\n     - sub-item\n",
        cursor: { line: 1, ch: 6 },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe(" - item 1\n     - item 2\n         - sub-item");
    expect(root.getCursor()).toEqual({ line: 1, ch: 10 });
  });

  describe("ordered list renumbering setting", () => {
    function indent(
      mode: "start-from-1" | "keep-first-number" | "disabled",
      text: string,
      line: number,
    ) {
      const root = makeRoot({
        editor: makeEditor({ text, cursor: { line, ch: 3 } }),
        settings: Object.assign(makeSettings(), {
          orderedListRenumbering: mode,
        }),
      });
      new IndentList(root, "  ").perform();
      return root.print();
    }

    test("start-from-1 numbers a new sublist from 1", () => {
      expect(indent("start-from-1", "1. a\n2. b", 1)).toBe("1. a\n  1. b");
    });

    test("keep-first-number starts a new sublist at 1", () => {
      expect(indent("keep-first-number", "1. a\n2. b", 1)).toBe("1. a\n  1. b");
    });

    test("keep-first-number keeps the first number of an existing sublist", () => {
      expect(indent("keep-first-number", "1. a\n  5. x\n2. b", 2)).toBe(
        "1. a\n  5. x\n  6. b",
      );
    });

    test("disabled leaves the number alone", () => {
      expect(indent("disabled", "1. a\n2. b", 1)).toBe("1. a\n  2. b");
      expect(indent("disabled", "1. a\n  5. x\n2. b", 2)).toBe(
        "1. a\n  5. x\n  2. b",
      );
    });
  });

  test("should keep the cursor in place when the number gets shorter", () => {
    const items = Array.from(
      { length: 10 },
      (_, i) => `${i + 1}. item ${i + 1}`,
    );
    const root = makeRoot({
      editor: makeEditor({
        text: items.join("\n"),
        cursor: { line: 9, ch: "10. item 10".length },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "    ");
    op.perform();

    expect(root.print().split("\n")[9]).toBe("    1. item 10");
    expect(root.getCursor()).toEqual({ line: 9, ch: "    1. item 10".length });
  });
});

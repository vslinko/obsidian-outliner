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

  test.each([
    [" ", "- "],
    ["  ", "- "],
    ["   ", "- "],
    ["   ", "1. "],
  ])(
    "should not put a tab after the leading spaces of a root item (%j, %j)",
    (indent, bullet) => {
      const root = makeRoot({
        editor: makeEditor({
          text: `${indent}${bullet}item 1\n${indent}${bullet}item 2\n`,
          cursor: { line: 1, ch: indent.length + bullet.length },
        }),
        settings: makeSettings(),
      });

      const op = new IndentList(root, "\t");
      op.perform();

      expect(root.print()).toBe(
        `${indent}${bullet}item 1\n${indent}    ${bullet}item 2`,
      );
      expect(root.getCursor()).toEqual({
        line: 1,
        ch: indent.length + 4 + bullet.length,
      });
    },
  );

  describe("ordered list renumbering setting", () => {
    function indent(
      mode: "start-from-1" | "keep-first-number" | "disabled",
      text: string,
      line: number,
      ch = 3,
    ) {
      const root = makeRoot({
        editor: makeEditor({ text, cursor: { line, ch } }),
        settings: Object.assign(makeSettings(), {
          orderedListRenumbering: mode,
        }),
      });
      new IndentList(root, "  ").perform();
      return root;
    }

    test("start-from-1 numbers a new sublist from 1", () => {
      expect(indent("start-from-1", "1. a\n2. b", 1).print()).toBe(
        "1. a\n  1. b",
      );
    });

    test("keep-first-number starts a new sublist at 1", () => {
      expect(indent("keep-first-number", "1. a\n2. b", 1).print()).toBe(
        "1. a\n  1. b",
      );
    });

    test("keep-first-number keeps the first number of an existing sublist", () => {
      expect(indent("keep-first-number", "1. a\n  5. x\n2. b", 2).print()).toBe(
        "1. a\n  5. x\n  6. b",
      );
    });

    test.each([10, 100])(
      "keep-first-number maps positions when %s becomes 1",
      (number) => {
        for (const offset of [0, 1, "child".length]) {
          const root = indent(
            "keep-first-number",
            `8. a\n9. b\n${number}. child`,
            2,
            `${number}. `.length + offset,
          );
          expect(root.print()).toBe("8. a\n9. b\n  1. child");
          expect(root.getCursor()).toEqual({
            line: 2,
            ch: "  1. ".length + offset,
          });
        }
      },
    );

    test.each([
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 4],
      [4, 4],
    ])("keep-first-number maps marker position %s to %s", (before, after) => {
      const root = indent(
        "keep-first-number",
        "8. a\n9. b\n100. child",
        2,
        before,
      );
      expect(root.print()).toBe("8. a\n9. b\n  1. child");
      expect(root.getCursor()).toEqual({ line: 2, ch: after });
    });

    test("keep-first-number does not shift a note cursor when its item's marker shrinks", () => {
      const root = indent(
        "keep-first-number",
        "8. a\n9. b\n100. child\n    note",
        3,
        6,
      );
      expect(root.print()).toBe("8. a\n9. b\n  1. child\n      note");
      expect(root.getCursor()).toEqual({ line: 3, ch: 8 });
    });

    test("disabled leaves the number and text offset alone", () => {
      expect(indent("disabled", "1. a\n2. b", 1).print()).toBe("1. a\n  2. b");
      expect(indent("disabled", "1. a\n  5. x\n2. b", 2).print()).toBe(
        "1. a\n  5. x\n  2. b",
      );
      const root = indent("disabled", "8. a\n9. b\n100. child", 2, 6);
      expect(root.print()).toBe("8. a\n9. b\n  100. child");
      expect(root.getCursor()).toEqual({ line: 2, ch: 8 });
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

  test("should indent a list subtree inside a callout box (#611)", () => {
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
        cursor: { line: 2, ch: "> - Parent".length },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "    ");
    op.perform();

    expect(root.print()).toBe(
      [
        "> - Before",
        ">     - Parent",
        ">         - Child",
        ">             - Grandchild",
        "> - Sibling",
      ].join("\n"),
    );
    expect(root.getCursor()).toEqual({ line: 2, ch: ">     - Parent".length });
    expect(op.shouldUpdate()).toBe(true);
    expect(op.shouldStopPropagation()).toBe(true);
  });

  test("should preserve tab indentation after blockquote prefix when indenting inside a callout (#611)", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "> [!note]\n> - Before\n> - Parent\n",
        cursor: { line: 2, ch: "> - Parent".length },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "\t");
    op.perform();

    expect(root.print()).toBe("> - Before\n> \t- Parent");
    expect(root.getCursor()).toEqual({ line: 2, ch: "> \t- Parent".length });
  });

  test("should renumber ordered lists and map cursor inside a callout box (#611)", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "> [!note]\n> 1. First\n> 2. Second\n",
        cursor: { line: 2, ch: "> 2. Second".length },
      }),
      settings: makeSettings(),
    });

    const op = new IndentList(root, "  ");
    op.perform();

    expect(root.print()).toBe("> 1. First\n>   1. Second");
    expect(root.getCursor()).toEqual({ line: 2, ch: ">   1. Second".length });
  });
});

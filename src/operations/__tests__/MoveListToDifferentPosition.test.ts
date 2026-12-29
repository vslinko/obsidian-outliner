import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";
import { MoveListToDifferentPosition } from "../MoveListToDifferentPosition";

describe("MoveListToDifferentPosition operation", () => {
  test("should move list before another list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(2); // item 3
    const placeToMove = root.getListUnderLine(0); // item 1

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "before",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("- item 3\n- item 1\n- item 2");
    expect(op.shouldStopPropagation()).toBe(true);
    expect(op.shouldUpdate()).toBe(true);
  });

  test("should move list after another list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 0, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(0); // item 1
    const placeToMove = root.getListUnderLine(1); // item 2

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "after",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("- item 2\n- item 1\n- item 3");
  });

  test("should move list inside another list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(2); // item 3
    const placeToMove = root.getListUnderLine(0); // item 1

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "inside",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("- item 1\n  - item 3\n- item 2");
  });

  test.each([
    ["  ", "      "],
    ["   ", "       "],
    ["    ", "        "],
    ["\t", "\t\t"],
  ])(
    "should not put a tab after spaces when moving inside another list (%j)",
    (indent, childIndent) => {
      const root = makeRoot({
        editor: makeEditor({
          text: `- item 1\n${indent}- item 1.1\n- item 2\n`,
          cursor: { line: 2, ch: 5 },
        }),
        settings: makeSettings(),
      });

      const op = new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(2),
        root.getListUnderLine(1),
        "inside",
        "\t",
      );
      op.perform();

      expect(root.print()).toBe(
        `- item 1\n${indent}- item 1.1\n${childIndent}- item 2`,
      );
    },
  );

  test.each(["-", "1."])(
    "should preserve tab-indented descendants and notes when moving %s inside a space-indented item",
    (bullet) => {
      const root = makeRoot({
        editor: makeEditor({
          text: `${bullet} Dragged\n\tparent note\n\t\tindented note\n\t- Descendant\n\t\tchild note\n\t\t- Grandchild\n- Parent\n  - Target`,
          cursor: { line: 4, ch: 5 },
        }),
      });

      const op = new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(0),
        root.getListUnderLine(7),
        "inside",
        "\t",
      );
      op.perform();

      expect(root.print()).toBe(
        `- Parent\n  - Target\n      ${bullet} Dragged\n          parent note\n              indented note\n          - Descendant\n              child note\n              - Grandchild`,
      );
      expect(root.getCursor()).toEqual({ line: 6, ch: 17 });
      const reparsed = makeRoot({
        editor: makeEditor({ text: root.print(), cursor: root.getCursor() }),
      });
      expect(reparsed).not.toBeNull();
      expect(reparsed.getListUnderLine(5).getParent()).toBe(
        reparsed.getListUnderLine(2),
      );
      expect(reparsed.getListUnderLine(7).getParent()).toBe(
        reparsed.getListUnderLine(5),
      );
    },
  );

  test.each(["before", "after"] as const)(
    "should preserve a tab-indented subtree when moving %s a space-indented sibling",
    (where) => {
      const root = makeRoot({
        editor: makeEditor({
          text: "1. Dragged\n\t- Descendant\n- Parent\n  - Target",
          cursor: { line: 1, ch: 5 },
        }),
      });
      new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(0),
        root.getListUnderLine(3),
        where,
        "\t",
      ).perform();
      const moved = "  1. Dragged\n      - Descendant";
      expect(root.print()).toBe(
        where === "before"
          ? `- Parent\n${moved}\n  - Target`
          : `- Parent\n  - Target\n${moved}`,
      );
      expect(root.getCursor()).toEqual({
        line: where === "before" ? 2 : 3,
        ch: 10,
      });
    },
  );

  test("should measure mixed indentation at the original tab stops", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- Source\n   1. Dragged\n   \t\t- Descendant\n- Parent\n  - Target",
        cursor: { line: 2, ch: 8 },
      }),
    });
    new MoveListToDifferentPosition(
      root,
      root.getListUnderLine(1),
      root.getListUnderLine(4),
      "inside",
      "\t",
    ).perform();
    expect(root.print()).toBe(
      "- Source\n- Parent\n  - Target\n      1. Dragged\n           - Descendant",
    );
    expect(root.getCursor()).toEqual({ line: 4, ch: 14 });
  });

  test("should preserve a cursor within note text after expanding its leading tabs", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- Dragged\n\t```\n\t\tcode\tcontent\n\t```\n- Parent\n  - Target",
        cursor: { line: 2, ch: 4 },
      }),
    });
    new MoveListToDifferentPosition(
      root,
      root.getListUnderLine(0),
      root.getListUnderLine(5),
      "inside",
      "\t",
    ).perform();
    expect(root.print()).toBe(
      "- Parent\n  - Target\n      - Dragged\n          ```\n              code\tcontent\n          ```",
    );
    expect(root.getCursor()).toEqual({ line: 4, ch: 16 });
  });

  test("should keep tab suffixes unchanged when a move preserves tab stops", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- Dragged\n\t- Descendant\n- Target",
        cursor: { line: 1, ch: 4 },
      }),
    });
    new MoveListToDifferentPosition(
      root,
      root.getListUnderLine(0),
      root.getListUnderLine(2),
      "inside",
      "\t",
    ).perform();
    expect(root.print()).toBe("- Target\n\t- Dragged\n\t\t- Descendant");
    expect(root.getCursor()).toEqual({ line: 2, ch: 5 });
  });

  test("should adjust indentation correctly when moving a list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n  - item 1.1\n- item 2\n",
        cursor: { line: 2, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(2); // item 2
    const placeToMove = root.getListUnderLine(1); // item 1.1

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "inside",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("- item 1\n  - item 1.1\n    - item 2");
  });

  test("should move list with all its children", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n  - item 2.1\n  - item 2.2\n- item 3\n",
        cursor: { line: 1, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(1); // item 2 with children
    const placeToMove = root.getListUnderLine(4); // item 3

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "after",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe(
      "- item 1\n- item 3\n- item 2\n  - item 2.1\n  - item 2.2",
    );
  });

  test("should do nothing if attempting to move a list to itself", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 1, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(1); // item 2
    const placeToMove = listToMove; // same list

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "after",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("- item 1\n- item 2\n- item 3");
    expect(op.shouldStopPropagation()).toBe(false);
    expect(op.shouldUpdate()).toBe(false);
  });

  test("should recalculate numeric bullets after moving a list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "1. item 1\n2. item 2\n3. item 3\n",
        cursor: { line: 0, ch: 5 },
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(0); // item 1
    const placeToMove = root.getListUnderLine(2); // item 3

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "after",
      "  ",
    );
    op.perform();

    expect(root.print()).toBe("1. item 2\n2. item 3\n3. item 1");
  });

  test("should keep cursor with moved list if cursor was inside the moved list", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "- item 1\n- item 2\n- item 3\n",
        cursor: { line: 2, ch: 5 }, // cursor inside item 3
      }),
      settings: makeSettings(),
    });

    const listToMove = root.getListUnderLine(2); // item 3
    const placeToMove = root.getListUnderLine(0); // item 1

    const op = new MoveListToDifferentPosition(
      root,
      listToMove,
      placeToMove,
      "before",
      "  ",
    );
    op.perform();

    expect(root.getCursor().line).toBe(0); // cursor now at first line (moved with item 3)
    expect(root.getCursor().ch).toBe(5); // ch position maintained
  });
});

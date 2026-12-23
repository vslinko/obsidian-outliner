import {
  List,
  Position,
  Root,
  isRangesIntersects,
  recalculateNumericBullets,
} from "..";

import { makeEditor, makeRoot, makeSettings } from "../../__mocks__";

function parseRanges(str: string): {
  a: [Position, Position];
  b: [Position, Position];
} {
  return {
    a: [
      { line: 0, ch: str.indexOf("[") },
      { line: 0, ch: str.indexOf("]") },
    ],
    b: [
      { line: 0, ch: str.indexOf("(") },
      { line: 0, ch: str.indexOf(")") },
    ],
  };
}

describe("isRangesIntersects", () => {
  const cases = [
    ["[--(-]--)", true],
    ["(--[-)--]", true],
    ["[--(--)--]", true],
    ["(--[--]--)", true],
    ["[--](--)", false],
    ["(--)[--]", false],
  ];

  test.each(cases)(
    "when ranges are '%s' then result is %s",
    (ranges: string, result: boolean) => {
      const { a, b } = parseRanges(ranges);

      expect(isRangesIntersects(a, b)).toBe(result);
    },
  );
});

describe("recalculateNumericBullets", () => {
  test("should return list under line", () => {
    const root = makeRoot({
      editor: makeEditor({
        text: "4. one\n\t3. two\n\t2. three\n1. four",
        cursor: { line: 0, ch: 0 },
      }),
    });

    recalculateNumericBullets(root);

    expect(root.print()).toBe("1. one\n\t1. two\n\t2. three\n2. four");
  });

  test.each([
    ["start-from-1", "1. one\n2. two\n\t1. a\n\t2. b"],
    ["keep-first-number", "7. one\n8. two\n\t4. a\n\t5. b"],
    ["disabled", "7. one\n3. two\n\t4. a\n\t9. b"],
  ] as const)("renumbers ordered lists in %s mode", (mode, expected) => {
    const root = makeRoot({
      editor: makeEditor({
        text: "7. one\n3. two\n\t4. a\n\t9. b",
        cursor: { line: 0, ch: 0 },
      }),
      settings: Object.assign(makeSettings(), {
        orderedListRenumbering: mode,
      }),
    });

    recalculateNumericBullets(root);

    expect(root.print()).toBe(expected);
  });

  test.each([
    [0, 0], // Before the indent.
    [1, 1], // Inside the indent.
    [2, 2], // Before the marker.
    [3, 3], // Inside the retained part of the marker.
    [4, 4],
    [5, 4], // Inside the removed part of the marker.
    [6, 4], // The marker's right boundary.
    [7, 5], // The content's left boundary.
    [9, 7], // Inside the content.
    [11, 9], // The line's right boundary.
  ])("maps ch=%i to ch=%i when a marker shrinks", (ch, expectedCh) => {
    const pos = { line: 7, ch };
    const root = new Root({ line: 7, ch: 0 }, { line: 7, ch: 11 }, [
      { anchor: pos, head: pos },
    ]);
    root
      .getRootList()
      .addAfterAll(new List(root, "  ", "100.", "", " ", "abcd", false));

    recalculateNumericBullets(root);

    expect(root.print()).toBe("  1. abcd");
    expect(root.getSelections()).toEqual([
      {
        anchor: { line: 7, ch: expectedCh },
        head: { line: 7, ch: expectedCh },
      },
    ]);
    expect(pos).toEqual({ line: 7, ch });
  });

  test.each([
    [0, 0],
    [1, 1],
    [2, 3],
    [3, 4],
    [5, 6],
    [7, 8],
  ])("maps ch=%i to ch=%i when a marker grows", (ch, expectedCh) => {
    const pos = { line: 9, ch };
    const root = new Root({ line: 0, ch: 0 }, { line: 9, ch: 7 }, [
      { anchor: pos, head: pos },
    ]);
    for (let i = 0; i < 10; i++) {
      root
        .getRootList()
        .addAfterAll(new List(root, "", "9.", "", " ", "abcd", false));
    }

    recalculateNumericBullets(root);

    expect(root.print().split("\n")[9]).toBe("10. abcd");
    expect(root.getCursor()).toEqual({ line: 9, ch: expectedCh });
  });

  test("keeps marker positions within an empty item after shortening", () => {
    const pos = { line: 0, ch: 4 };
    const root = new Root({ line: 0, ch: 0 }, { line: 0, ch: 5 }, [
      { anchor: pos, head: pos },
    ]);
    root
      .getRootList()
      .addAfterAll(new List(root, "", "100.", "", " ", "", false));

    recalculateNumericBullets(root);

    expect(root.print()).toBe("1. ");
    expect(root.getCursor()).toEqual({ line: 0, ch: 2 });
  });

  test("maps all selection endpoints by absolute line, including nested items and notes", () => {
    const selections = [
      { anchor: { line: 7, ch: 5 }, head: { line: 10, ch: 6 } },
      { anchor: { line: 11, ch: 5 }, head: { line: 7, ch: 9 } },
      { anchor: { line: 8, ch: 4 }, head: { line: 9, ch: 3 } },
      { anchor: { line: 6, ch: 1 }, head: { line: 12, ch: 1 } },
    ];
    const root = new Root({ line: 7, ch: 0 }, { line: 11, ch: 9 }, selections);
    const parent = new List(root, "", "100.", "", " ", "parent", false);
    parent.setNotesIndent("  ");
    parent.addLine("note");
    parent.addAfterAll(new List(root, "  ", "-", "", " ", "plain", false));
    parent.addAfterAll(new List(root, "  ", "22.", "", " ", "child", false));
    root.getRootList().addAfterAll(parent);
    root
      .getRootList()
      .addAfterAll(new List(root, "", "100.", "", " ", "tail", false));

    recalculateNumericBullets(root);

    expect(root.print()).toBe(
      "1. parent\n  note\n  - plain\n  1. child\n2. tail",
    );
    const expected = [
      { anchor: { line: 7, ch: 3 }, head: { line: 10, ch: 5 } },
      { anchor: { line: 11, ch: 3 }, head: { line: 7, ch: 7 } },
      selections[2],
      selections[3],
    ];
    expect(root.getSelections()).toEqual(expected);
    recalculateNumericBullets(root);
    expect(root.getSelections()).toEqual(expected);
  });

  test("renumbers a repeated-1 list and many selections in a single traversal", () => {
    const size = 1000;
    const selections = Array.from({ length: size }, (_, i) => ({
      anchor: { line: i + 10, ch: 3 },
      head: { line: i + 10, ch: 3 },
    }));
    const root = new Root(
      { line: 10, ch: 0 },
      { line: size + 9, ch: 7 },
      selections,
    );
    const lineCounts = Array.from({ length: size }, () => {
      const list = new List(root, "", "1.", "", " ", "item", false);
      root.getRootList().addAfterAll(list);
      return jest.spyOn(list, "getLineCount");
    });
    const lookup = jest.spyOn(root, "getContentLinesRangeOf");
    const getSelections = jest.spyOn(root, "getSelections");
    const replaceSelections = jest.spyOn(root, "replaceSelections");

    recalculateNumericBullets(root);

    expect(lookup).not.toHaveBeenCalled();
    expect(
      lineCounts.reduce((sum, spy) => sum + spy.mock.calls.length, 0),
    ).toBe(size);
    expect(getSelections).toHaveBeenCalledTimes(1);
    expect(replaceSelections).toHaveBeenCalledTimes(1);
    expect(root.print().split("\n")[size - 1]).toBe("1000. item");
    expect(root.getSelections()[9].head).toEqual({ line: 19, ch: 4 });
    expect(root.getCursor()).toEqual({ line: size + 9, ch: 6 });
  });
});

describe("Root", () => {
  describe("getListUnderLine", () => {
    test("should return list under line", () => {
      const root = makeRoot({
        editor: makeEditor({
          text: "- one\n\t- two\n- three",
          cursor: { line: 0, ch: 0 },
        }),
      });

      const list = root.getListUnderLine(1);

      expect(list).toBeDefined();
      expect(list.print()).toBe("\t- two\n");
    });

    test("should return list under line when line is note", () => {
      const root = makeRoot({
        editor: makeEditor({
          text: "- one\n\tnote1\n\t- two\n\t\tnote2\n- three",
          cursor: { line: 0, ch: 0 },
        }),
      });

      const list = root.getListUnderLine(3);

      expect(list).toBeDefined();
      expect(list.print()).toBe("\t- two\n\t\tnote2\n");
    });
  });

  describe("getContentLinesRangeOf", () => {
    test("should return range of list", () => {
      const root = makeRoot({
        editor: makeEditor({
          text: "- one\n\t- two\n- three",
          cursor: { line: 0, ch: 0 },
        }),
      });

      const range = root.getContentLinesRangeOf(
        root.getChildren()[0].getChildren()[0],
      );

      expect(range).toStrictEqual([1, 1]);
    });

    test("should return range of list when list has notes", () => {
      const root = makeRoot({
        editor: makeEditor({
          text: "- one\n\tnote1\n\t- two\n\t\tnote2\n- three",
          cursor: { line: 0, ch: 0 },
        }),
      });

      const range = root.getContentLinesRangeOf(
        root.getChildren()[0].getChildren()[0],
      );

      expect(range).toStrictEqual([2, 3]);
    });
  });
});

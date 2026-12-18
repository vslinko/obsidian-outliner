import { makeEditor, makeLogger, makeSettings } from "../../__mocks__";
import { List, Root } from "../../root";
import { Parser } from "../../services/Parser";
import { MoveListDown } from "../MoveListDown";
import { MoveListUp } from "../MoveListUp";

function parse(state: string[], tabSize = 4) {
  const lines = state.slice();
  const line = lines.findIndex((value) => value.includes("|"));
  const ch = lines[line].indexOf("|");
  lines[line] = lines[line].replace("|", "");
  const editor = makeEditor({ text: lines.join("\n"), cursor: { line, ch } });
  const parser = new Parser(makeLogger(), makeSettings());
  const root = parser.parse(editor, editor.getCursor(), {
    listItemIndentation: "columns",
    tabSize,
  });
  expect(root).not.toBeNull();
  expect(root.print()).toBe(lines.join("\n"));
  return root;
}

function hierarchy(parent: Root | List): unknown[] {
  return parent.getChildren().map((list) => ({
    lines: list.getLines(),
    children: hierarchy(list),
  }));
}

function expectState(root: Root, state: string[], tabSize = 4) {
  const expected = parse(state, tabSize);
  expect(root.print()).toBe(expected.print());
  expect(root.getCursor()).toEqual(expected.getCursor());
  expect(hierarchy(root)).toEqual(hierarchy(expected));
  const lines = root.print().split("\n");
  const cursor = root.getCursor();
  lines[cursor.line] =
    lines[cursor.line].slice(0, cursor.ch) +
    "|" +
    lines[cursor.line].slice(cursor.ch);
  expect(hierarchy(parse(lines, tabSize))).toEqual(hierarchy(root));
}

describe("mixed-indent movement (#532)", () => {
  test.each([2, 4, 8])(
    "uses tab stops of size %i and preserves original character positions",
    (tabSize) => {
      const spaces = " ".repeat(tabSize);
      // A leading space followed by a tab still ends at the first tab stop.
      const first = [" \t- A|", `${spaces}${spaces}- A1`];
      const second = [`${spaces}- B`, "\t\t- B1"];
      const before = ["- root", ...first, ...second];
      const root = parse(before, tabSize);
      expect(root.getChildren()[0].getChildren()).toHaveLength(2);
      expect(root.getListUnderLine(2).getParent()).toBe(
        root.getListUnderLine(1),
      );
      new MoveListDown(root, tabSize).perform();
      expectState(root, ["- root", ...second, ...first], tabSize);
      new MoveListUp(root, tabSize).perform();
      expectState(root, before, tabSize);
    },
  );

  test.each(["down", "up"])(
    "%s: unequal-column siblings remain siblings after reparsing",
    (direction) => {
      const root = parse([
        "- root",
        "\t- A|",
        "\t  note",
        "        - child",
        "  - B",
      ]);
      if (direction === "down") {
        new MoveListDown(root).perform();
        expectState(root, [
          "- root",
          "  - B",
          "  - A|",
          "    note",
          "      - child",
        ]);
      } else {
        root.replaceCursor({ line: 4, ch: 5 });
        new MoveListUp(root).perform();
        expectState(root, [
          "- root",
          "\t- B|",
          "\t- A",
          "\t  note",
          "        - child",
        ]);
      }
    },
  );

  test.each([
    ["down", 0, false],
    ["down", 1, false],
    ["down", 0, true],
    ["down", 1, true],
    ["up", 0, false],
    ["up", 1, false],
    ["up", 0, true],
    ["up", 1, true],
  ] as const)(
    "%s keeps an indentation cursor on its moved line (ch=%i, note=%s)",
    (direction, ch, note) => {
      const down = direction === "down";
      const root = parse(
        down
          ? ["- root", "\t  - A|", "\t    note", "  - B"]
          : ["- root", "\t- A", "  - B|", "    note"],
      );
      root.replaceCursor({ line: (down ? 1 : 2) + Number(note), ch });
      const operation = down ? new MoveListDown(root) : new MoveListUp(root);
      operation.perform();
      expect(operation.shouldUpdate()).toBe(true);
      expect(root.print()).toBe(
        down
          ? "- root\n  - B\n  - A\n    note"
          : "- root\n\t- B\n\t  note\n\t- A",
      );
      expect(root.getCursor()).toEqual({
        line: (down ? 2 : 1) + Number(note),
        ch: Math.max(0, ch - 1),
      });
    },
  );

  test.each([2, 4, 8])(
    "cross-parent rebasing uses configured tab size %i in both directions",
    (tabSize) => {
      const root = parse(
        ["- source", "\t- mo|ved", "\t\t- child", "- destination", " - last"],
        tabSize,
      );
      const expected = [
        "- source",
        "- destination",
        " - mo|ved",
        `${" ".repeat(tabSize + 1)}- child`,
        " - last",
      ];
      new MoveListDown(root, tabSize).perform();
      expectState(root, expected, tabSize);
      // Restore a tab-indented destination to force width-changing Up too.
      const up = parse(
        ["- destination", " - first", "- source", "\t- mo|ved", "\t\t- child"],
        tabSize,
      );
      new MoveListUp(up, tabSize).perform();
      expectState(
        up,
        [
          "- destination",
          " - first",
          " - mo|ved",
          `${" ".repeat(tabSize + 1)}- child`,
          "- source",
        ],
        tabSize,
      );
    },
  );

  test.each([false, true])(
    "equal-column cross-parent movement preserves every byte (existing destination child=%s)",
    (existing) => {
      const source = ["- source", "\t- mo|ved", "        - child"];
      const destination = [
        "- destination",
        ...(existing ? ["    - last"] : []),
      ];
      const root = parse([...source, ...destination]);
      new MoveListDown(root).perform();
      expectState(root, [
        "- source",
        "- destination",
        "\t- mo|ved",
        "        - child",
        ...(existing ? ["    - last"] : []),
      ]);
      new MoveListUp(root).perform();
      expectState(root, [...source, ...destination]);
    },
  );

  test.each([false, true])(
    "cross-parent movement rebases mixed descendants and a note cursor (note=%s)",
    (note) => {
      const before = [
        "- source",
        `\t- ${note ? "moved" : "mo|ved"}`,
        `\t  ${note ? "no|te" : "note"}`,
        "        - child",
        "- destination",
        "  - last",
      ];
      const root = parse(before);
      new MoveListDown(root).perform();
      expectState(root, [
        "- source",
        "- destination",
        `  - ${note ? "moved" : "mo|ved"}`,
        `    ${note ? "no|te" : "note"}`,
        "      - child",
        "  - last",
      ]);
      new MoveListUp(root).perform();
      // The empty source inherits a two-space step; it must not recover a tab
      // by normalizing the document or lose the child's relative indent.
      expectState(root, [
        "- source",
        `  - ${note ? "moved" : "mo|ved"}`,
        `    ${note ? "no|te" : "note"}`,
        "      - child",
        "- destination",
        "  - last",
      ]);
    },
  );

  test("moving up rebases tab descendants without flattening them", () => {
    const root = parse([
      "- destination",
      "  - first",
      "- source",
      "    - mo|ved",
      "\t\t- child",
    ]);
    new MoveListUp(root).perform();
    expectState(root, [
      "- destination",
      "  - first",
      "  - mo|ved",
      "      - child",
      "- source",
    ]);
  });

  test("an empty receiving parent uses a column-relative step", () => {
    const root = parse([
      "- root",
      "\t- source",
      "        - mo|ved",
      "            - child",
      "    - destination",
    ]);
    new MoveListDown(root).perform();
    expectState(root, [
      "- root",
      "\t- source",
      "    - destination",
      "        - mo|ved",
      "            - child",
    ]);
  });

  test("column parsing is opt-in and does not leak into other consumers", () => {
    const parser = new Parser(makeLogger(), makeSettings());
    const editor = makeEditor({
      text: "- root\n\t- A\n        - child\n    - B",
      cursor: { line: 1, ch: 4 },
    });
    expect(parser.parse(editor)).toBeNull();
    for (const tabSize of [4, 8, 2]) {
      const root = parser.parse(editor, editor.getCursor(), {
        listItemIndentation: "columns",
        tabSize,
      });
      expect(root).not.toBeNull();
      expect(root.print()).toBe(
        editor.getLine(0) + "\n\t- A\n        - child\n    - B",
      );
      expect(root.getListUnderLine(2).getParent()).toBe(
        root.getListUnderLine(tabSize === 8 ? 0 : 1),
      );
      expect(parser.parse(editor)).toBeNull();
    }
  });
});

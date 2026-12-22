import { makeEditor, makeLogger, makeSettings } from "../../__mocks__";
import { MoveListToDifferentPosition } from "../../operations/MoveListToDifferentPosition";
import { Parser } from "../Parser";

const original = [
  "- Parent A",
  "\t- Child A",
  "\t      - Grandchild A",
  "\t\t\tcontinuation",
  "- Parent B",
  "\t- Child B",
  "- Parent C",
].join("\n");

function parse(text = original, cursor = { line: 0, ch: 2 }, tabSize = 4) {
  const parser = new Parser(makeLogger(), makeSettings());
  const editor = makeEditor({ text, cursor });
  return { parser, editor, root: parser.parse(editor, cursor, tabSize) };
}

describe("independent note prefixes for DnD (#598)", () => {
  test("opts only DnD into the first note's column comparison", () => {
    const { parser, editor, root } = parse();
    expect(parser.parse(editor)).toBeNull();
    expect(parser.parseRange(editor)).toEqual([]);
    expect(root.print()).toBe(original);
    expect(root.clone().print()).toBe(original);
    const note = root.getListUnderLine(3);
    expect(note.getFirstLineIndent()).toBe("\t      ");
    expect(note.getNotesIndent()).toBe("\t\t\t");
    expect(note.getLinesInfo()[1]).toEqual({
      text: "continuation",
      from: { line: 3, ch: 3 },
      to: { line: 3, ch: 15 },
    });
    for (let line = 0; line < 7; line++) {
      expect(parser.parse(editor, { line, ch: 0 }, 4).print()).toBe(original);
    }
  });

  test.each([
    [2, false],
    [4, true],
    [8, true],
  ])(
    "uses the editor tab size %s rather than a fixed TAB width",
    (tabSize, accepted) => {
      expect(parse(original, undefined, tabSize).root !== null).toBe(accepted);
    },
  );

  test.each([
    "- a\n  - \n  sometext",
    "- bla\n\t```\n\t- sss\n\t```",
    "- a\n\t- child\n  outdented text",
    "- a\n\t- child\n    equal-column text",
    "- a\n\t- child\n\t\tnote\n        different note prefix",
    "- a\n  - child\n\t- different item prefix",
  ])("continues rejecting ambiguous/unsupported structure %j", (text) => {
    expect(parse(text).root).toBeNull();
  });

  test("preserves established note indentation and extra indented content", () => {
    const text = original.replace(
      "continuation",
      "continuation\n\t\t\t  more\n\t\t\t",
    );
    const { root } = parse(text);
    expect(root.print()).toBe(text);
    expect(root.getListUnderLine(5)).toBe(root.getListUnderLine(2));
  });

  test.each([
    {
      name: "root after sibling, exact original whitespace",
      from: 0,
      to: 6,
      where: "after" as const,
      expected: [
        "- Parent B",
        "\t- Child B",
        "- Parent C",
        ...original.split("\n").slice(0, 4),
      ].join("\n"),
    },
    {
      name: "nested child to root",
      from: 1,
      to: 6,
      where: "after" as const,
      expected:
        "- Parent A\n- Parent B\n\t- Child B\n- Parent C\n- Child A\n      - Grandchild A\n\t\tcontinuation",
    },
    {
      name: "note-owning item to root, cutting through a TAB",
      from: 2,
      to: 6,
      where: "after" as const,
      expected:
        "- Parent A\n\t- Child A\n- Parent B\n\t- Child B\n- Parent C\n- Grandchild A\n  continuation",
    },
    {
      name: "root inside a sibling",
      from: 0,
      to: 6,
      where: "inside" as const,
      expected:
        "- Parent B\n\t- Child B\n- Parent C\n    - Parent A\n    \t- Child A\n    \t      - Grandchild A\n    \t\t\tcontinuation",
    },
    {
      name: "root before an indented target",
      from: 0,
      to: 5,
      where: "before" as const,
      expected:
        "- Parent B\n\t- Parent A\n\t\t- Child A\n\t\t      - Grandchild A\n\t\t\t\tcontinuation\n\t- Child B\n- Parent C",
    },
  ])(
    "moves $name without flattening the note/subtree",
    ({ from, to, where, expected }) => {
      const { parser, root } = parse();
      new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(from),
        root.getListUnderLine(to),
        where,
        "    ",
        4,
      ).perform();
      expect(root.print()).toBe(expected);
      const reader = makeEditor({ text: expected, cursor: root.getCursor() });
      const reparsed = parser.parse(reader, root.getCursor(), 4);
      expect(reparsed.print()).toBe(expected);
      expect(reparsed.getContentEnd().line).toBe(
        expected.split("\n").length - 1,
      );
    },
  );

  test.each([
    { tabSize: 4, item: "\t      ", notePrefix: "  ", codePrefix: "      " },
    {
      tabSize: 8,
      item: "\t      ",
      notePrefix: "          ",
      codePrefix: "                  ",
    },
    { tabSize: 2, item: "\t  ", notePrefix: "\t", codePrefix: "\t\t" },
  ])(
    "rebases complete note lines and code at tab size $tabSize",
    ({ tabSize, item, notePrefix, codePrefix }) => {
      const text = original
        .replace("\t      - Grandchild", `${item}- Grandchild`)
        .replace("continuation", "continuation\n\t\t\t\n\t\t\t\tcode");
      const { parser, root } = parse(text, { line: 5, ch: 6 }, tabSize);
      new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(2),
        root.getListUnderLine(8),
        "after",
        "    ",
        tabSize,
      ).perform();
      const expected = [
        "- Parent A",
        "\t- Child A",
        "- Parent B",
        "\t- Child B",
        "- Parent C",
        "- Grandchild A",
        notePrefix + "continuation",
        notePrefix,
        codePrefix + "code",
      ].join("\n");
      expect(root.print()).toBe(expected);
      expect(root.getCursor()).toEqual({ line: 8, ch: codePrefix.length + 2 });
      expect(
        parser
          .parse(
            makeEditor({ text: expected, cursor: root.getCursor() }),
            root.getCursor(),
            tabSize,
          )
          .print(),
      ).toBe(expected);
    },
  );

  test.each([
    { from: 0, expectedCh: 10 },
    { from: 1, expectedCh: 9 },
  ])(
    "keeps a descendant-note cursor attached when moving line $from",
    ({ from, expectedCh }) => {
      const { root } = parse(original, { line: 3, ch: 10 });
      new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(from),
        root.getListUnderLine(6),
        "after",
        "    ",
        4,
      ).perform();
      expect(root.getCursor()).toEqual({ line: 6, ch: expectedCh });
    },
  );

  test.each([0, 3, 10, 15])(
    "keeps a note cursor valid at ch=%s when its item moves to root",
    (ch) => {
      const { root } = parse(original, { line: 3, ch });
      new MoveListToDifferentPosition(
        root,
        root.getListUnderLine(2),
        root.getListUnderLine(6),
        "after",
        "    ",
        4,
      ).perform();
      expect(root.getCursor()).toEqual({ line: 6, ch: Math.max(0, ch - 1) });
    },
  );
});

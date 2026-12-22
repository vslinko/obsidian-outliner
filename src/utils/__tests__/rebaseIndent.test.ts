import { indentColumns, rebaseIndent } from "../rebaseIndent";

describe("DnD note indentation", () => {
  test.each([
    ["\t      ", 4, 10],
    [" \t", 4, 4],
    [" \t\t", 2, 4],
    ["\t\t\t", 8, 24],
  ])("measures %j at tab size %s in columns", (indent, tabSize, width) => {
    expect(indentColumns(indent, tabSize)).toBe(width);
  });

  test.each([
    { tabSize: 8, oldBase: "\t      ", expected: "          " },
    { tabSize: 2, oldBase: "\t  ", expected: "\t" },
  ])(
    "rebases an independent note at tab size $tabSize",
    ({ tabSize, oldBase, expected }) => {
      expect(rebaseIndent("\t\t\t", oldBase, "", tabSize)).toBe(expected);
    },
  );

  test.each([
    ["\t\t\t", "\t      ", "", "  "],
    ["\t\t\t", "\t", "", "\t\t"],
    ["\t\t\t", "", "    ", "    \t\t\t"],
    ["\t\t\t", "\t      ", "  ", "    "],
    ["\t\t\t", "\t      ", "\t      ", "\t\t\t"],
    ["\t\t", "", " ", "         "],
  ])("rebases %j from %j to %j", (indent, oldBase, newBase, expected) => {
    const result = rebaseIndent(indent, oldBase, newBase, 4);
    expect(result).toBe(expected);
    expect(indentColumns(result, 4) - indentColumns(newBase, 4)).toBe(
      indentColumns(indent, 4) - indentColumns(oldBase, 4),
    );
  });
});

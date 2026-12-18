import { indentWidth, rebaseIndent } from "../indentation";

test.each([
  [" \t", 4, 4],
  ["\t ", 4, 5],
  ["  \t", 2, 4],
  [" \t\t", 8, 16],
])("indentWidth(%j, %i) = %i", (indent, tabSize, width) => {
  expect(indentWidth(indent, tabSize)).toBe(width);
});

test.each([
  ["        ", 4, "\t", "        "],
  ["\t\t", 4, "    ", "\t\t"],
  ["\t\t", 4, "  ", "      "],
  ["  \t", 2, "    ", "      "],
  ["\t\t", 2, " ", "       "],
  ["        ", 4, "  ", "      "],
])(
  "rebaseIndent(%j, %i, %j) preserves relative columns",
  (indent, old, base, expected) => {
    expect(rebaseIndent(indent, old, base, 4)).toBe(expected);
    expect(indentWidth(expected, 4) - indentWidth(base, 4)).toBe(
      indentWidth(indent, 4) - old,
    );
  },
);

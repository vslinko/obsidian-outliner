import { createReindent } from "../createReindent";

describe("createReindent", () => {
  test.each([
    ["", "      ", "\t", "          "],
    ["", "      ", "\t\t", "              "],
    ["   ", "      ", "   \t\t", "           "],
    ["\t", "  ", "\t \t", "      "],
    ["", "    ", "\t", "    \t"],
    ["  ", "      ", "  \t", "      \t"],
    ["  ", " ", "    ", "   "],
    ["", "   ", "", "   "],
    ["", "      ", "    ", "          "],
    ["\t", "      ", "\t", "      "],
  ])(
    "replacing %j with %j maps %j to %j",
    (oldIndent, indent, current, expected) => {
      expect(createReindent(oldIndent, indent)(current)).toBe(expected);
    },
  );
});

import { getChildIndentChars } from "../getChildIndentChars";

describe("getChildIndentChars", () => {
  test.each([
    ["", "\t", "\t"],
    ["\t", "\t", "\t"],
    [" ", "\t", "    "],
    ["    ", "\t", "    "],
    ["\t ", "\t", "    "],
    ["", "  ", "  "],
    ["  ", "  ", "  "],
    ["\t", "  ", "  "],
  ])("after %j with a default of %j is %j", (indent, chars, expected) => {
    expect(getChildIndentChars(indent, chars)).toBe(expected);
  });
});

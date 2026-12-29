import { getIndentColumns } from "../getIndentColumns";

describe("getIndentColumns", () => {
  test.each([
    ["", 0],
    ["   ", 3],
    ["\t", 4],
    ["  \t", 4],
    ["    \t", 8],
    ["\t \t", 8],
    ["\t\t  ", 10],
  ])("%j occupies %i Markdown columns", (indent, expected) => {
    expect(getIndentColumns(indent)).toBe(expected);
  });
});

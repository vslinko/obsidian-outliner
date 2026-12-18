// Columns describe hierarchy; editor positions and stored prefixes remain
// character offsets. A tab advances to the next stop, not by a fixed width.
export function indentWidth(indent: string, tabSize: number): number {
  let column = 0;
  for (const char of indent) {
    column += char === "\t" ? tabSize - (column % tabSize) : 1;
  }
  return column;
}

export function rebaseIndent(
  indent: string,
  oldBaseWidth: number,
  newBase: string,
  tabSize: number,
): string {
  const newBaseWidth = indentWidth(newBase, tabSize);
  if (oldBaseWidth === newBaseWidth) return indent;

  let column = 0;
  let offset = 0;
  while (offset < indent.length && column < oldBaseWidth) {
    column += indent[offset++] === "\t" ? tabSize - (column % tabSize) : 1;
  }
  // A cut through a tab retains the columns to its right as spaces.
  const suffix = " ".repeat(column - oldBaseWidth) + indent.slice(offset);
  const result = newBase + suffix;
  const relativeWidth = indentWidth(indent, tabSize) - oldBaseWidth;
  return indentWidth(result, tabSize) === newBaseWidth + relativeWidth
    ? result
    : newBase + " ".repeat(relativeWidth);
}

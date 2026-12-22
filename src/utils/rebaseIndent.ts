export function indentColumns(indent: string, tabSize: number): number {
  let column = 0;
  for (const char of indent) {
    column += char === "\t" ? tabSize - (column % tabSize) : 1;
  }
  return column;
}

// Move a literal prefix between bases without slicing a note by its item's
// character count: its independent prefix can contain fewer, wider TABs.
export function rebaseIndent(
  indent: string,
  oldBase: string,
  newBase: string,
  tabSize: number,
): string {
  if (oldBase === newBase) return indent;

  const oldWidth = indentColumns(oldBase, tabSize);
  const relativeWidth = indentColumns(indent, tabSize) - oldWidth;
  let cut = 0;
  while (
    cut < indent.length &&
    indentColumns(indent.slice(0, cut), tabSize) < oldWidth
  ) {
    cut++;
  }
  const candidate = newBase + indent.slice(cut);
  const targetWidth = indentColumns(newBase, tabSize) + relativeWidth;
  // Preserve the suffix when TAB stops still agree. Otherwise spaces preserve
  // the relative columns, including a base that cuts through a TAB.
  return indentColumns(candidate, tabSize) === targetWidth
    ? candidate
    : newBase + " ".repeat(relativeWidth);
}

/** Markdown tabs advance to the next four-column tab stop. */
export function getIndentColumns(indent: string): number {
  let columns = 0;
  for (const char of indent) {
    columns += char === "\t" ? 4 - (columns % 4) : 1;
  }
  return columns;
}

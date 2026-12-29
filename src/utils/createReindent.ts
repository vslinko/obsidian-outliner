import { getIndentColumns } from "./getIndentColumns";

/** Replace a shared indentation prefix without changing relative Markdown columns. */
export function createReindent(oldIndent: string, indent: string) {
  const oldColumns = getIndentColumns(oldIndent);
  const tabStopsChanged = oldColumns % 4 !== getIndentColumns(indent) % 4;
  return (current: string) => {
    const suffix = current.slice(oldIndent.length);
    // Changing the prefix's tab-stop phase must not change the relative depth
    // of descendants, notes, or additional indentation inside fenced code.
    return (
      indent +
      (tabStopsChanged && suffix.includes("\t")
        ? " ".repeat(getIndentColumns(current) - oldColumns)
        : suffix)
    );
  };
}

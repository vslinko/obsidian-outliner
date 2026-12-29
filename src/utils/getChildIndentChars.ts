const TAB_WIDTH = 4;

/**
 * Returns the characters that indent a child one step deeper than `indent`.
 *
 * A tab after leading spaces only reaches the next tab stop, so it can add as
 * little as one column, and Live Preview doesn't show `   \t- item` as a list
 * item. Spaces are followed by spaces instead. Markdown counts a tab as four
 * columns, whatever tab size the editor displays.
 */
export function getChildIndentChars(
  indent: string,
  defaultIndentChars: string,
): string {
  return indent.endsWith(" ")
    ? defaultIndentChars.replace(/\t/g, " ".repeat(TAB_WIDTH))
    : defaultIndentChars;
}

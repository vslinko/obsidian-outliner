import { Logger } from "./Logger";
import { Settings } from "./Settings";

import { List, Root } from "../root";
import { checkboxRe } from "../utils/checkboxRe";

const blockquotePrefixRe = /^(?: {0,3}> ?)+/;
const bulletSignRe = `(?:[-*+]|\\d+\\.)`;
const optionalCheckboxRe = `(?:${checkboxRe})?`;

const listItemWithoutSpacesRe = new RegExp(`^${bulletSignRe}( |\t)`);
const topLevelListItemRe = new RegExp(`^ {0,3}${bulletSignRe}( |\t)`);
const listItemRe = new RegExp(`^[ \t]*${bulletSignRe}( |\t)`);
const stringWithSpacesRe = new RegExp(`^[ \t]+`);
const parseListItemRe = new RegExp(
  `^([ \t]*)(${bulletSignRe})( |\t)(${optionalCheckboxRe})(.*)$`,
);

export interface ReaderPosition {
  line: number;
  ch: number;
}

export interface ReaderSelection {
  anchor: ReaderPosition;
  head: ReaderPosition;
}

export interface Reader {
  getCursor(): ReaderPosition;
  getLine(n: number): string;
  lastLine(): number;
  listSelections(): ReaderSelection[];
  getAllFoldedLines(): number[];
}

interface ParseListList {
  getFirstLineIndent(): string;
  setNotesIndent(notesIndent: string): void;
  getNotesIndent(): string | null;
  addLine(text: string): void;
  getParent(): ParseListList | null;
  addAfterAll(list: ParseListList): void;
}

export class Parser {
  constructor(
    private logger: Logger,
    private settings: Settings,
  ) {}

  parseRange(editor: Reader, fromLine = 0, toLine = editor.lastLine()): Root[] {
    const lists: Root[] = [];

    for (let i = fromLine; i <= toLine; i++) {
      const line = editor.getLine(i);
      const stripped = this.stripLinePrefix(line, this.getLinePrefix(line));

      if (i === fromLine || (stripped !== null && this.isListItem(stripped))) {
        const list = this.parseWithLimits(editor, i, fromLine, toLine);

        if (list) {
          lists.push(list);
          i = list.getContentEnd().line;
        }
      }
    }

    return lists;
  }

  parse(editor: Reader, cursor = editor.getCursor()): Root | null {
    return this.parseWithLimits(editor, cursor.line, 0, editor.lastLine());
  }

  private parseWithLimits(
    editor: Reader,
    parsingStartLine: number,
    limitFrom: number,
    limitTo: number,
  ): Root | null {
    const d = this.logger.bind("parseList");
    const error = (msg: string): null => {
      d(msg);
      return null;
    };

    const rawLine = editor.getLine(parsingStartLine);
    const linePrefix = this.getLinePrefix(rawLine);
    const getLine = (n: number): string | null =>
      this.stripLinePrefix(editor.getLine(n), linePrefix);
    const line = getLine(parsingStartLine);

    let listLookingPos: number | null = null;

    if (line !== null && this.isListItem(line)) {
      listLookingPos = parsingStartLine;
    } else if (line !== null && this.isLineWithIndent(line)) {
      let listLookingPosSearch = parsingStartLine - 1;
      while (listLookingPosSearch >= 0) {
        const line = getLine(listLookingPosSearch);
        if (line === null) {
          break;
        }
        if (this.isListItem(line)) {
          listLookingPos = listLookingPosSearch;
          break;
        } else if (this.isLineWithIndent(line)) {
          listLookingPosSearch--;
        } else {
          break;
        }
      }
    }

    if (listLookingPos === null) {
      return null;
    }

    let listStartLine: number | null = null;
    let listStartLineLookup = listLookingPos;
    while (listStartLineLookup >= 0) {
      const line = getLine(listStartLineLookup);
      if (
        line === null ||
        (!this.isListItem(line) && !this.isLineWithIndent(line))
      ) {
        break;
      }
      if (this.isTopLevelListItem(line)) {
        listStartLine = listStartLineLookup;
        if (
          this.isListItemWithoutSpaces(line) &&
          listStartLineLookup <= limitFrom
        ) {
          break;
        }
      }
      listStartLineLookup--;
    }

    if (listStartLine === null) {
      return null;
    }

    let listEndLine = listLookingPos;
    let listEndLineLookup = listLookingPos;
    while (listEndLineLookup <= editor.lastLine()) {
      const line = getLine(listEndLineLookup);
      if (
        line === null ||
        (!this.isListItem(line) && !this.isLineWithIndent(line))
      ) {
        break;
      }
      if (!this.isEmptyLine(line)) {
        listEndLine = listEndLineLookup;
      }
      if (listEndLineLookup >= limitTo) {
        listEndLine = limitTo;
        break;
      }
      listEndLineLookup++;
    }

    // Whitespace that cannot be represented as a note separates lists. Resolve
    // both boundaries before building the model, regardless of cursor position.
    for (const boundary of this.findWhitespaceBoundaries(
      getLine,
      listStartLine,
      listEndLine,
    )) {
      if (boundary === parsingStartLine) {
        return null;
      }
      if (boundary < parsingStartLine) {
        listStartLine = boundary + 1;
      } else {
        listEndLine = boundary - 1;
        break;
      }
    }

    const rootIndent = this.findRootIndent(getLine, listStartLine, listEndLine);
    if (rootIndent === null) {
      return null;
    }

    // A segment must start with a top-level item, not orphaned notes/children.
    while (
      listStartLine <= parsingStartLine &&
      this.getListItemIndent(getLine(listStartLine)) !== rootIndent
    ) {
      listStartLine++;
    }

    if (listStartLine > parsingStartLine || listEndLine < parsingStartLine) {
      return null;
    }

    const root = new Root(
      { line: listStartLine, ch: 0 },
      { line: listEndLine, ch: editor.getLine(listEndLine).length },
      editor.listSelections().map((r) => ({
        anchor: { line: r.anchor.line, ch: r.anchor.ch },
        head: { line: r.head.line, ch: r.head.ch },
      })),
      this.settings.orderedListRenumbering,
      linePrefix,
    );

    let currentParent: ParseListList = root.getRootList();
    let currentList: ParseListList | null = null;
    let currentIndent = rootIndent;

    const foldedLines = editor.getAllFoldedLines();

    for (let l = listStartLine; l <= listEndLine; l++) {
      const line = getLine(l);
      if (line === null) {
        return error(
          `Unable to parse list: expected list item or note, got "${editor.getLine(l)}"`,
        );
      }
      const matches = parseListItemRe.exec(line);

      if (matches) {
        const [, indent, bullet, spaceAfterBullet] = matches;
        let [, , , , optionalCheckbox, content] = matches;

        content = optionalCheckbox + content;
        if (this.settings.keepCursorWithinContent !== "bullet-and-checkbox") {
          optionalCheckbox = "";
        }

        const compareLength = Math.min(currentIndent.length, indent.length);
        const indentSlice = indent.slice(0, compareLength);
        const currentIndentSlice = currentIndent.slice(0, compareLength);

        if (indentSlice !== currentIndentSlice) {
          const expected = currentIndentSlice
            .replace(/ /g, "S")
            .replace(/\t/g, "T");
          const got = indentSlice.replace(/ /g, "S").replace(/\t/g, "T");

          return error(
            `Unable to parse list: expected indent "${expected}", got "${got}"`,
          );
        }

        if (indent.length > currentIndent.length) {
          currentParent = currentList;
          currentIndent = indent;
        } else if (indent.length < currentIndent.length) {
          while (
            currentParent.getFirstLineIndent().length >= indent.length &&
            currentParent.getParent()
          ) {
            currentParent = currentParent.getParent();
          }
          currentIndent = indent;
        }

        const foldRoot = foldedLines.includes(l);

        currentList = new List(
          root,
          indent,
          bullet,
          optionalCheckbox,
          spaceAfterBullet,
          content,
          foldRoot,
        );
        currentParent.addAfterAll(currentList);
      } else if (this.isLineWithIndent(line)) {
        if (!currentList) {
          return error(
            `Unable to parse list: expected list item, got empty line`,
          );
        }

        const indentToCheck = currentList.getNotesIndent() || currentIndent;

        if (line.indexOf(indentToCheck) !== 0) {
          const expected = indentToCheck.replace(/ /g, "S").replace(/\t/g, "T");
          const got = line
            .match(/^[ \t]*/)[0]
            .replace(/ /g, "S")
            .replace(/\t/g, "T");

          return error(
            `Unable to parse list: expected indent "${expected}", got "${got}"`,
          );
        }

        if (!currentList.getNotesIndent()) {
          const matches = line.match(/^[ \t]+/);

          if (!matches || matches[0].length <= currentIndent.length) {
            // Skipping a line would desynchronize the model and editor ranges.
            return error(
              `Unable to parse list: expected some indent, got no indent`,
            );
          }

          currentList.setNotesIndent(matches[0]);
        }

        currentList.addLine(line.slice(currentList.getNotesIndent().length));
      } else {
        return error(
          `Unable to parse list: expected list item or note, got "${line}"`,
        );
      }
    }

    return root;
  }

  private findWhitespaceBoundaries(
    getLine: (n: number) => string | null,
    fromLine: number,
    toLine: number,
  ): number[] {
    const boundaries: number[] = [];
    let itemIndent = "";
    let notesIndent: string | null = null;

    for (let l = fromLine; l <= toLine; l++) {
      const line = getLine(l);
      if (line === null) {
        continue;
      }
      const item = parseListItemRe.exec(line);
      if (item) {
        itemIndent = item[1];
        notesIndent = null;
      } else if (this.isLineWithIndent(line)) {
        const indent = line.match(/^[ \t]+/)[0];
        if (
          /^\s+$/.test(line) &&
          (!line.startsWith(notesIndent ?? itemIndent) ||
            (notesIndent === null && indent.length <= itemIndent.length))
        ) {
          boundaries.push(l);
          itemIndent = "";
          notesIndent = null;
        } else if (notesIndent === null) {
          notesIndent = indent;
        }
      }
    }

    return boundaries;
  }

  private findRootIndent(
    getLine: (n: number) => string | null,
    fromLine: number,
    toLine: number,
  ): string | null {
    let minIndent: string | null = null;

    for (let l = fromLine; l <= toLine; l++) {
      const line = getLine(l);
      if (line === null || !this.isTopLevelListItem(line)) {
        continue;
      }

      const indent = this.getListItemIndent(line);
      if (minIndent === null || indent.length < minIndent.length) {
        minIndent = indent;
        if (minIndent.length === 0) {
          break;
        }
      }
    }

    return minIndent;
  }

  private getLinePrefix(line: string): string {
    const match = blockquotePrefixRe.exec(line);
    return match ? match[0] : "";
  }

  private stripLinePrefix(line: string, linePrefix: string): string | null {
    if (linePrefix === "") {
      return line;
    }
    return line.startsWith(linePrefix) ? line.slice(linePrefix.length) : null;
  }

  private getListItemIndent(line: string | null): string | null {
    if (line === null) {
      return null;
    }
    const match = parseListItemRe.exec(line);
    return match ? match[1] : null;
  }

  private isEmptyLine(line: string) {
    return line.length === 0;
  }

  private isLineWithIndent(line: string) {
    return stringWithSpacesRe.test(line);
  }

  private isListItem(line: string) {
    return listItemRe.test(line);
  }

  private isListItemWithoutSpaces(line: string) {
    return listItemWithoutSpacesRe.test(line);
  }

  private isTopLevelListItem(line: string) {
    return topLevelListItemRe.test(line);
  }
}

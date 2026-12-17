import { Operation } from "./Operation";

import { List, Position, Root, recalculateNumericBullets } from "../root";
import { checkboxRe } from "../utils/checkboxRe";
import { isEmptyLineOrEmptyCheckbox } from "../utils/isEmptyLineOrEmptyCheckbox";

export interface GetZoomRange {
  getZoomRange(): { from: Position; to: Position } | null;
}

export class CreateNewItem implements Operation {
  private stopPropagation = false;
  private updated = false;
  private skippedInsideCodeblock = false;

  constructor(
    private root: Root,
    private defaultIndentChars: string,
    private getZoomRange: GetZoomRange,
    private after: boolean = true,
    private shouldOutdentEmptyLines: boolean = true,
  ) {}

  shouldStopPropagation() {
    return this.stopPropagation;
  }

  shouldUpdate() {
    return this.updated;
  }

  wasSkippedInsideCodeblock() {
    return this.skippedInsideCodeblock;
  }

  perform() {
    const { root } = this;

    if (!root.hasSingleSelection()) {
      return;
    }

    const selection = root.getSelection();
    if (!selection || selection.anchor.line !== selection.head.line) {
      return;
    }

    const list = root.getListUnderCursor();
    const lines = list.getLinesInfo();

    // Only skip creation of new items for empty lines if outdenting is enabled
    // When outdenting is disabled, we want to create new items for empty lines
    if (
      lines.length === 1 &&
      isEmptyLineOrEmptyCheckbox(lines[0].text) &&
      this.shouldOutdentEmptyLines
    ) {
      return;
    }

    const cursor = root.getCursor();
    const lineUnderCursor = lines.find((l) => l.from.line === cursor.line);

    if (cursor.ch < lineUnderCursor.from.ch) {
      return;
    }

    const { oldLines, newLines } = lines.reduce(
      (acc, line) => {
        if (cursor.line > line.from.line) {
          acc.oldLines.push(line.text);
        } else if (cursor.line === line.from.line) {
          const left = line.text.slice(0, selection.from - line.from.ch);
          const right = line.text.slice(selection.to - line.from.ch);
          acc.oldLines.push(left);
          acc.newLines.push(right);
        } else if (cursor.line < line.from.line) {
          acc.newLines.push(line.text);
        }

        return acc;
      },
      {
        oldLines: [],
        newLines: [],
      },
    );

    const codeBlockBacticks = oldLines.join("\n").split("```").length - 1;
    const isInsideCodeblock =
      codeBlockBacticks > 0 && codeBlockBacticks % 2 !== 0;

    if (isInsideCodeblock) {
      this.skippedInsideCodeblock = true;
      return;
    }

    this.stopPropagation = true;
    this.updated = true;

    const zoomRange = this.getZoomRange.getZoomRange();
    const listIsZoomingRoot = Boolean(
      zoomRange &&
      list.getFirstLineContentStart().line >= zoomRange.from.line &&
      list.getLastLineContentEnd().line <= zoomRange.from.line,
    );

    // Enter immediately before a task's text inserts a task above it rather
    // than splitting off the checkbox and losing the original checked state.
    if (
      this.after &&
      (!zoomRange ||
        list.getFirstLineContentStart().line !== zoomRange.from.line) &&
      selection.from === selection.to &&
      oldLines.length === 1 &&
      new RegExp(`^${checkboxRe}$`).test(oldLines[0]) &&
      newLines[0].length > 0
    ) {
      const newList = new List(
        list.getRoot(),
        list.getFirstLineIndent(),
        list.getBullet(),
        "[ ] ",
        list.getSpaceAfterBullet(),
        "[ ] ",
        false,
      );
      list.getParent().addBefore(list, newList);
      root.replaceCursor(newList.getFirstLineContentStartAfterCheckbox());
      recalculateNumericBullets(root);
      return;
    }

    const hasChildren = !list.isEmpty();
    const childIsFolded = list.isFoldRoot();
    const endPos = list.getLastLineContentEnd();
    const endOfLine = cursor.line === endPos.line && cursor.ch === endPos.ch;

    const onChildLevel =
      this.after &&
      (listIsZoomingRoot || (hasChildren && !childIsFolded && endOfLine));

    const indent = onChildLevel
      ? hasChildren
        ? list.getChildren()[0].getFirstLineIndent()
        : list.getFirstLineIndent() + this.defaultIndentChars
      : list.getFirstLineIndent();

    const bullet =
      onChildLevel && hasChildren
        ? list.getChildren()[0].getBullet()
        : list.getBullet();

    const spaceAfterBullet =
      onChildLevel && hasChildren
        ? list.getChildren()[0].getSpaceAfterBullet()
        : list.getSpaceAfterBullet();

    const prefix = new RegExp(`^${checkboxRe}`).test(oldLines[0]) ? "[ ] " : "";

    const newList = new List(
      list.getRoot(),
      indent,
      bullet,
      prefix,
      spaceAfterBullet,
      prefix + newLines.shift(),
      false,
    );

    if (newLines.length > 0) {
      newList.setNotesIndent(list.getNotesIndent());
      for (const line of newLines) {
        newList.addLine(line);
      }
    }

    if (onChildLevel) {
      list.addBeforeAll(newList);
    } else {
      if (this.after && (!childIsFolded || !endOfLine)) {
        const children = list.getChildren();
        for (const child of children) {
          list.removeChild(child);
          newList.addAfterAll(child);
        }
      }

      if (this.after) {
        list.getParent().addAfter(list, newList);
      } else {
        list.getParent().addBefore(list, newList);
      }
    }

    list.replaceLines(oldLines);

    const newListStart = newList.getFirstLineContentStart();
    root.replaceCursor({
      line: newListStart.line,
      ch: newListStart.ch + prefix.length,
    });

    recalculateNumericBullets(root);
  }
}

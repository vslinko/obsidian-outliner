import { Operation } from "./Operation";

import { List, Position, Root, recalculateNumericBullets } from "../root";
import { checkboxRe } from "../utils/checkboxRe";
import { getChildIndentChars } from "../utils/getChildIndentChars";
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

    let { oldLines, newLines } = lines.reduce(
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
        : list.getFirstLineIndent() +
          getChildIndentChars(
            list.getFirstLineIndent(),
            this.defaultIndentChars,
          )
      : list.getFirstLineIndent();

    const bullet =
      onChildLevel && hasChildren
        ? list.getChildren()[0].getBullet()
        : list.getBullet();

    const spaceAfterBullet =
      onChildLevel && hasChildren
        ? list.getChildren()[0].getSpaceAfterBullet()
        : list.getSpaceAfterBullet();

    const checkbox =
      new RegExp(`^${checkboxRe}`).exec(lines[0].text)?.[0] ?? "";
    const atContentStart = oldLines[0] === checkbox;
    const afterCheckboxWhitespace =
      checkbox.length > 0 &&
      oldLines[0].startsWith(checkbox) &&
      /^[ \t]*$/.test(oldLines[0].slice(checkbox.length));
    const insertBefore =
      this.after &&
      (!zoomRange || lines[0].from.line !== zoomRange.from.line) &&
      !onChildLevel &&
      selection.from === selection.to &&
      cursor.line === lines[0].from.line &&
      (atContentStart || afterCheckboxWhitespace) &&
      newLines.some((line) => line.length > 0);

    // Before any task text, insert above the untouched item, preserving its
    // checkbox, spacing, notes, children and folding state instead of splitting.
    if (insertBefore) {
      oldLines = lines.map((line) => line.text);
      newLines = [""];
    }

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
      if (this.after && !insertBefore && (!childIsFolded || !endOfLine)) {
        const children = list.getChildren();
        for (const child of children) {
          list.removeChild(child);
          newList.addAfterAll(child);
        }
      }

      if (this.after && !insertBefore) {
        list.getParent().addAfter(list, newList);
      } else {
        list.getParent().addBefore(list, newList);
      }
    }

    list.replaceLines(oldLines);

    if (/^\d+\./.test(newList.getBullet())) {
      if (onChildLevel && !hasChildren) {
        newList.replateBullet("1.");
      } else if (root.getOrderedListRenumbering() === "disabled") {
        const prev = newList.getParent().getPrevSiblingOf(newList);
        const prevNumber = prev && /^(\d+)\./.exec(prev.getBullet());
        if (prevNumber) {
          newList.replateBullet(`${parseInt(prevNumber[1], 10) + 1}.`);
        }
      }
    }

    // Extra spaces/tabs count as content characters: only offset zero keeps
    // typing above; an offset cursor stays at its original position below.
    const keepCursorOnOriginal = insertBefore && !atContentStart;
    const cursorStart = (
      keepCursorOnOriginal ? list : newList
    ).getFirstLineContentStart();
    root.replaceCursor({
      line: cursorStart.line,
      ch:
        cursorStart.ch +
        (keepCursorOnOriginal
          ? selection.from - lines[0].from.ch
          : prefix.length),
    });

    recalculateNumericBullets(root);
  }
}

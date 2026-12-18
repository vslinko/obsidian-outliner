import { Operation } from "./Operation";

import { Root, recalculateNumericBullets } from "../root";
import { indentWidth, rebaseIndent } from "../utils/indentation";

export class MoveListUp implements Operation {
  private stopPropagation = false;
  private updated = false;

  constructor(
    private root: Root,
    private tabSize = 4,
  ) {}

  shouldStopPropagation() {
    return this.stopPropagation;
  }

  shouldUpdate() {
    return this.updated;
  }

  perform() {
    const { root } = this;

    if (!root.hasSingleCursor()) {
      return;
    }

    this.stopPropagation = true;

    const list = root.getListUnderCursor();
    const parent = list.getParent();
    const grandParent = parent.getParent();
    const prev = parent.getPrevSiblingOf(list);

    const listStartLineBefore = root.getContentLinesRangeOf(list)[0];
    const cursorOnNote = root.getCursor().line > listStartLineBefore;
    const oldCursorIndent = cursorOnNote
      ? list.getNotesIndent()
      : list.getFirstLineIndent();

    if (!prev && grandParent) {
      const newParent = grandParent.getPrevSiblingOf(parent);

      if (newParent) {
        const oldIndent = list.getFirstLineIndent();
        const newIndent =
          newParent.getChildren().last()?.getFirstLineIndent() ??
          rebaseIndent(
            oldIndent,
            indentWidth(parent.getFirstLineIndent(), this.tabSize),
            newParent.getFirstLineIndent(),
            this.tabSize,
          );

        this.updated = true;
        parent.removeChild(list);
        newParent.addAfterAll(list);
        list.reindent(newIndent, this.tabSize);
      }
    } else if (prev) {
      this.updated = true;
      parent.removeChild(list);
      parent.addBefore(prev, list);
      list.reindent(prev.getFirstLineIndent(), this.tabSize);
    }

    if (!this.updated) {
      return;
    }

    const newCursorIndent = cursorOnNote
      ? list.getNotesIndent()
      : list.getFirstLineIndent();
    const indentDiff = newCursorIndent.length - oldCursorIndent.length;
    const listStartLineAfter = root.getContentLinesRangeOf(list)[0];
    const lineDiff = listStartLineAfter - listStartLineBefore;

    const cursor = root.getCursor();
    root.replaceCursor({
      line: cursor.line + lineDiff,
      ch: Math.max(0, cursor.ch + indentDiff),
    });

    recalculateNumericBullets(root);
  }
}

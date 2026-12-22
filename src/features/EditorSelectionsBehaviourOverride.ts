import { Plugin } from "obsidian";

import { EditorSelection, Prec } from "@codemirror/state";
import { EditorView, ViewPlugin, ViewUpdate, keymap } from "@codemirror/view";

import { Feature } from "./Feature";

import { MyEditor, getEditorFromState } from "../editor";
import { ExpandSelectionToFullItems } from "../operations/ExpandSelectionToFullItems";
import { KeepCursorOutsideFoldedLines } from "../operations/KeepCursorOutsideFoldedLines";
import { KeepCursorWithinListContent } from "../operations/KeepCursorWithinListContent";
import { OperationPerformer } from "../services/OperationPerformer";
import { Parser } from "../services/Parser";
import { Settings } from "../services/Settings";

export class EditorSelectionsBehaviourOverride implements Feature {
  constructor(
    private plugin: Plugin,
    private settings: Settings,
    private parser: Parser,
    private operationPerformer: OperationPerformer,
  ) {}

  async load() {
    this.plugin.registerEditorExtension(
      ViewPlugin.define((view) => {
        const win = view.dom.win;
        const pending = new Set<number>();

        return {
          update: (update: ViewUpdate) => {
            for (const tr of update.transactions) {
              if (
                !tr.selection ||
                (!this.settings.expandSelection &&
                  this.settings.keepCursorWithinContent === "never")
              ) {
                continue;
              }

              const editor = getEditorFromState(tr.startState);
              const timeout = win.setTimeout(() => {
                pending.delete(timeout);
                this.handleSelectionsChanges(editor);
              }, 0);
              pending.add(timeout);
            }
          },
          destroy: () => {
            for (const timeout of pending) {
              win.clearTimeout(timeout);
            }
            pending.clear();
          },
        };
      }),
    );
    this.plugin.registerEditorExtension(
      Prec.highest(keymap.of([{ key: "ArrowDown", run: this.movePastFold }])),
    );
  }

  async unload() {}

  private movePastFold = (view: EditorView) => {
    const { selection } = view.state;
    if (
      view.composing ||
      this.settings.keepCursorWithinContent === "never" ||
      selection.ranges.length !== 1 ||
      !selection.main.empty
    ) {
      return false;
    }

    const editor = getEditorFromState(view.state);
    if (!editor) {
      return false;
    }
    const root = this.parser.parse(editor);
    const list = root?.getListUnderCursor();
    if (!list?.isFoldRoot()) {
      return false;
    }

    // A wrapped folded line can make native Down stop at the hidden fold end.
    // Leave movement within visible visual rows (and out of the fold) native.
    const next = view.moveVertically(selection.main, true);
    const nextLine = editor.offsetToPos(next.head).line;
    const foldEndLine = list.getContentEndIncludingChildren().line;
    if (nextLine <= root.getCursor().line || nextLine > foldEndLine) {
      return false;
    }
    const afterFold = view.moveVertically(next, true);
    if (editor.offsetToPos(afterFold.head).line <= foldEndLine) {
      // There is no following visible row, for example at the document end.
      return false;
    }
    view.dispatch({
      selection: EditorSelection.create([afterFold]),
      scrollIntoView: true,
      userEvent: "select",
    });
    return true;
  };

  private handleSelectionsChanges = (editor: MyEditor) => {
    const root = this.parser.parse(editor);

    if (!root) {
      return;
    }

    if (this.settings.expandSelection) {
      const { shouldStopPropagation } = this.operationPerformer.applyOperation(
        root,
        new ExpandSelectionToFullItems(root),
        editor,
      );

      if (shouldStopPropagation) {
        return;
      }
    }

    if (this.settings.keepCursorWithinContent === "never") {
      return;
    }

    {
      const { shouldStopPropagation } = this.operationPerformer.applyOperation(
        root,
        new KeepCursorOutsideFoldedLines(root),
        editor,
      );

      if (shouldStopPropagation) {
        return;
      }
    }

    this.operationPerformer.applyOperation(
      root,
      new KeepCursorWithinListContent(root),
      editor,
    );
  };
}

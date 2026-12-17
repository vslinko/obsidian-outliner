import { Plugin } from "obsidian";

import { ViewPlugin, ViewUpdate } from "@codemirror/view";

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
  }

  async unload() {}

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

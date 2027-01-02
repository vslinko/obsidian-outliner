import { Plugin } from "obsidian";

import {
  EditorView,
  PluginValue,
  ViewPlugin,
  ViewUpdate,
} from "@codemirror/view";

import { Feature } from "./Feature";

import { MyEditor, getEditorFromState } from "../editor";
import { List } from "../root";
import { ObsidianSettings } from "../services/ObsidianSettings";
import { Parser } from "../services/Parser";
import { Settings } from "../services/Settings";

const VERTICAL_LINES_BODY_CLASS = "outliner-plugin-vertical-lines";

interface LineData {
  top: number;
  left: number;
  height: string;
  list: List;
}

class VerticalLinesPluginValue implements PluginValue {
  private scheduled: number;
  private editorWait: number;
  private scroller: HTMLElement;
  private contentContainer: HTMLElement;
  private editor: MyEditor;
  private lastLine: number;
  private lines: LineData[];
  private lineElements: HTMLElement[] = [];
  private markerMargin: number | null = null;

  constructor(
    private settings: Settings,
    private obsidianSettings: ObsidianSettings,
    private parser: Parser,
    private view: EditorView,
  ) {
    this.view.scrollDOM.addEventListener("scroll", this.onScroll);
    this.settings.onChange(this.scheduleRecalculate);

    this.prepareDom();
    this.waitForEditor();
  }

  private waitForEditor = () => {
    const editor = getEditorFromState(this.view.state);
    if (!editor) {
      this.editorWait = this.view.dom.win.setTimeout(this.waitForEditor, 0);
      return;
    }
    this.editor = editor;
    this.scheduleRecalculate();
  };

  private prepareDom() {
    this.scroller = this.view.dom.createDiv({
      cls: "outliner-plugin-list-lines-scroller",
    });
    this.contentContainer = this.scroller.createDiv({
      cls: "outliner-plugin-list-lines-content-container",
    });
  }

  private onScroll = (e: Event) => {
    const { scrollLeft, scrollTop } = e.target as HTMLElement;
    this.scroller.scrollTo(scrollLeft, scrollTop);
  };

  private scheduleRecalculate = () => {
    this.view.dom.win.clearTimeout(this.scheduled);
    this.scheduled = this.view.dom.win.setTimeout(this.calculate, 0);
  };

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.viewportChanged ||
      update.geometryChanged ||
      (update.selectionSet && this.markerMargin === null) ||
      update.transactions.some((tr) => tr.reconfigured)
    ) {
      this.scheduleRecalculate();
    }
  }

  private calculate = () => {
    this.lines = [];

    if (
      this.settings.verticalLines &&
      this.obsidianSettings.isDefaultThemeEnabled() &&
      this.view.viewportLineBlocks.length > 0 &&
      this.view.visibleRanges.length > 0
    ) {
      const fromLine = this.editor.offsetToPos(this.view.viewport.from).line;
      const toLine = this.editor.offsetToPos(this.view.viewport.to).line;
      const lists = this.parser.parseRange(this.editor, fromLine, toLine);

      for (const list of lists) {
        this.lastLine = list.getContentEnd().line;

        for (const c of list.getChildren()) {
          this.recursive(c);
        }
      }

      this.lines.sort((a, b) =>
        a.top === b.top ? a.left - b.left : a.top - b.top,
      );
    }

    this.updateDom();
  };

  private getNextSibling(list: List): List | null {
    let listTmp = list;
    let p = listTmp.getParent();
    while (p) {
      const nextSibling = p.getNextSiblingOf(listTmp);
      if (nextSibling) {
        return nextSibling;
      }
      listTmp = p;
      p = listTmp.getParent();
    }
    return null;
  }

  private getRenderedIndent(
    indent: string,
    rootIndent: string,
    renderedFrom: number,
    renderedTo: number,
  ): number | null {
    if (!indent.startsWith(rootIndent)) {
      return null;
    }

    for (const range of this.view.visibleRanges) {
      const from = Math.max(renderedFrom, range.from);
      const to = Math.min(renderedTo, range.to);
      if (from > to) {
        continue;
      }

      const firstLine = this.editor.offsetToPos(from).line;
      const lastLine = this.editor.offsetToPos(to).line;
      for (let line = firstLine; line <= lastLine; line++) {
        const originOffset = this.editor.posToOffset({
          line,
          ch: rootIndent.length,
        });
        const edgeOffset = this.editor.posToOffset({ line, ch: indent.length });
        if (
          originOffset < from ||
          edgeOffset > to ||
          !this.editor.getLine(line).startsWith(indent)
        ) {
          continue;
        }

        // A line gap can hide the first row's prefix. Try subsequent rendered
        // rows in this branch, measuring both boundaries on the same row.
        const origin = this.view.coordsAtPos(originOffset, -1);
        const edge = this.view.coordsAtPos(edgeOffset, -1);
        if (origin && edge) {
          // Obsidian can pad an indent unit beyond its last space. When the
          // indent ends with such a unit, measure the unit's box instead.
          const { node, offset } = this.view.domAtPos(edgeOffset, -1);
          const unit = node.parentElement?.closest(".cm-indent");
          const right =
            unit && offset === node.textContent.length
              ? unit.getBoundingClientRect().right
              : edge.right;
          return right - origin.left;
        }
      }
    }
    return null;
  }

  private recursive(
    list: List,
    parentCtx?: { rootIndent: string; rootLeft?: number },
  ) {
    const children = list.getChildren();

    // Continuation lines also need a guide, even without nested bullets.
    if (children.length === 0 && list.getLineCount() === 1) {
      return;
    }

    const indent = list.getRoot().getLinePrefix() + list.getFirstLineIndent();
    const fromOffset = this.editor.posToOffset({
      line: list.getFirstLineContentStart().line,
      ch: indent.length,
    });
    const nextSibling = this.getNextSibling(list);
    const tillLine = nextSibling
      ? nextSibling.getFirstLineContentStart().line - 1
      : this.lastLine;
    const tillOffset = this.editor.posToOffset({ line: tillLine, ch: 0 });

    let visibleFrom = this.view.visibleRanges[0].from;
    let visibleTo =
      this.view.visibleRanges[this.view.visibleRanges.length - 1].to;
    const zoomRange = this.editor.getZoomRange();
    if (zoomRange) {
      visibleFrom = Math.max(
        visibleFrom,
        this.editor.posToOffset(zoomRange.from),
      );
      visibleTo = Math.min(visibleTo, this.editor.posToOffset(zoomRange.to));
    }

    if (fromOffset > visibleTo || tillOffset < visibleFrom) {
      return;
    }

    const coords = this.view.coordsAtPos(fromOffset, 1);
    // A selected ancestor can be retained in a separate rendered range, with
    // an unrendered gap before the viewport. Only reject missing coordinates
    // inside a rendered range; ancestors in a gap can use visible children.
    if (
      !coords &&
      fromOffset >= visibleFrom &&
      this.view.visibleRanges.some(
        ({ from, to }) => fromOffset >= from && fromOffset <= to,
      )
    ) {
      return;
    }

    const context = parentCtx ?? { rootIndent: indent, rootLeft: coords?.left };
    // A root guide uses the root as its own horizontal origin.
    const offset =
      coords && context.rootLeft !== undefined
        ? coords.right - context.rootLeft
        : parentCtx
          ? this.getRenderedIndent(
              indent,
              context.rootIndent,
              coords ? fromOffset : visibleFrom,
              Math.min(
                visibleTo,
                this.editor.posToOffset({
                  line: tillLine,
                  ch: this.editor.getLine(tillLine).length,
                }),
              ),
            )
          : 0;
    if (offset === null) {
      return;
    }
    const left = Math.floor(offset);

    const top =
      visibleFrom > 0 && fromOffset < visibleFrom
        ? -20
        : this.view.lineBlockAt(fromOffset).top;
    const bottom =
      tillOffset > visibleTo
        ? this.view.lineBlockAt(visibleTo - 1).bottom
        : this.view.lineBlockAt(tillOffset).bottom;
    const height = bottom - top;

    if (height > 0 && !list.isFolded()) {
      const nextSibling = list.getParent().getNextSiblingOf(list);
      const hasNextSibling =
        !!nextSibling &&
        this.editor.posToOffset(nextSibling.getFirstLineContentStart()) <=
          visibleTo;

      this.lines.push({
        top,
        left,
        height: `calc(${height}px ${hasNextSibling ? "- 1.5em" : "- 2em"})`,
        list,
      });
    }

    for (const child of children) {
      if (!child.isEmpty() || child.getLineCount() > 1) {
        this.recursive(child, context);
      }
    }
  }

  private onClick = (e: MouseEvent) => {
    e.preventDefault();

    const line = this.lines[Number((e.target as HTMLElement).dataset.index)];

    switch (this.settings.verticalLinesAction) {
      case "zoom-in":
        this.zoomIn(line);
        break;

      case "toggle-folding":
        this.toggleFolding(line);
        break;
    }
  };

  private zoomIn(line: LineData) {
    const editor = getEditorFromState(this.view.state);

    editor.zoomIn(line.list.getFirstLineContentStart().line);
  }

  private toggleFolding(line: LineData) {
    const { list } = line;

    if (list.isEmpty()) {
      return;
    }

    let needToUnfold = true;
    const linesToToggle: number[] = [];
    for (const c of list.getChildren()) {
      if (c.isEmpty()) {
        continue;
      }
      if (!c.isFolded()) {
        needToUnfold = false;
      }
      linesToToggle.push(c.getFirstLineContentStart().line);
    }

    const editor = getEditorFromState(this.view.state);

    for (const l of linesToToggle) {
      if (needToUnfold) {
        editor.unfold(l);
      } else {
        editor.fold(l);
      }
    }
  }

  private updateDom() {
    const cmScroll = this.view.scrollDOM;
    const cmContent = this.view.contentDOM;
    const cmContentContainer = cmContent.parentElement;
    const cmSizer = cmContentContainer.parentElement;

    if (!this.view.dom.closest(".is-live-preview")) {
      this.markerMargin = null;
    } else {
      const bullet = cmContent.querySelector(
        ".cm-formatting-list .list-bullet",
      );
      const marker = bullet?.closest(".cm-formatting-list");
      if (marker) {
        const rect = bullet.getBoundingClientRect();
        // Match native marker padding and glyph width, not an assumed ch width.
        // Center the existing 5px click target (and its 1px stroke at x=2px).
        this.markerMargin =
          rect.left +
          rect.width / 2 -
          marker.getBoundingClientRect().left -
          2.5;
      }
      // Keep the last measurement when scrolling past all rendered bullets.
    }

    /**
     * Obsidian can add additional elements into Content Manager.
     * The most obvious case is the 'embedded-backlinks' core plugin that adds a menu inside a Content Manager.
     * We must take heights of all of these elements into account
     * to be able to calculate the correct size of lines' container.
     */
    let cmSizerChildrenSumHeight = 0;
    for (let i = 0; i < cmSizer.children.length; i++) {
      cmSizerChildrenSumHeight += cmSizer.children[i].clientHeight;
    }

    this.scroller.setCssStyles({ top: cmScroll.offsetTop + "px" });
    this.contentContainer.setCssStyles({
      height: cmSizerChildrenSumHeight + "px",
      marginLeft: cmContentContainer.offsetLeft + "px",
      marginTop:
        (cmContent.firstElementChild as HTMLElement).offsetTop - 24 + "px",
    });

    for (let i = 0; i < this.lines.length; i++) {
      if (this.lineElements.length === i) {
        const e = this.contentContainer.createDiv({
          cls: "outliner-plugin-list-line",
        });
        e.dataset.index = String(i);
        e.addEventListener("mousedown", this.onClick);
        this.lineElements.push(e);
      }

      const l = this.lines[i];
      const e = this.lineElements[i];
      e.setCssStyles({
        top: l.top + "px",
        left: l.left + "px",
        marginLeft: this.markerMargin === null ? "" : this.markerMargin + "px",
        height: l.height,
      });
      e.show();
    }

    for (let i = this.lines.length; i < this.lineElements.length; i++) {
      const e = this.lineElements[i];
      e.hide();
    }
  }

  destroy() {
    this.settings.removeCallback(this.scheduleRecalculate);
    this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
    this.view.dom.removeChild(this.scroller);
    this.view.dom.win.clearTimeout(this.scheduled);
    this.view.dom.win.clearTimeout(this.editorWait);
  }
}

export class VerticalLines implements Feature {
  private updateBodyClassInterval: number;

  constructor(
    private plugin: Plugin,
    private settings: Settings,
    private obsidianSettings: ObsidianSettings,
    private parser: Parser,
  ) {}

  async load() {
    this.updateBodyClass();
    this.updateBodyClassInterval = window.setInterval(() => {
      this.updateBodyClass();
    }, 1000);

    this.plugin.registerEditorExtension(
      ViewPlugin.define(
        (view) =>
          new VerticalLinesPluginValue(
            this.settings,
            this.obsidianSettings,
            this.parser,
            view,
          ),
      ),
    );
  }

  async unload() {
    window.clearInterval(this.updateBodyClassInterval);
    document.body.classList.remove(VERTICAL_LINES_BODY_CLASS);
  }

  private updateBodyClass = () => {
    const shouldExists =
      this.obsidianSettings.isDefaultThemeEnabled() &&
      this.settings.verticalLines;
    const exists = document.body.classList.contains(VERTICAL_LINES_BODY_CLASS);

    if (shouldExists && !exists) {
      document.body.classList.add(VERTICAL_LINES_BODY_CLASS);
    }

    if (!shouldExists && exists) {
      document.body.classList.remove(VERTICAL_LINES_BODY_CLASS);
    }
  };
}

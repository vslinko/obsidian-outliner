import type { OrderedListRenumbering } from "../services/Settings";
import { getIndentColumns } from "../utils/getIndentColumns";

export function cmpPos(a: Position, b: Position) {
  return a.line - b.line || a.ch - b.ch;
}

export function maxPos(a: Position, b: Position) {
  return cmpPos(a, b) < 0 ? b : a;
}

export function minPos(a: Position, b: Position) {
  return cmpPos(a, b) < 0 ? a : b;
}

export function isRangesIntersects(
  a: [Position, Position],
  b: [Position, Position],
) {
  return cmpPos(a[1], b[0]) >= 0 && cmpPos(a[0], b[1]) <= 0;
}

export function recalculateNumericBullets(root: Root) {
  const mode = root.getOrderedListRenumbering();
  if (mode === "disabled") {
    return;
  }

  const selections = root.getSelections();
  const positionsByLine = new Map<number, Position[]>();
  for (const { anchor, head } of selections) {
    for (const pos of [anchor, head]) {
      const positions = positionsByLine.get(pos.line) || [];
      positions.push(pos);
      positionsByLine.set(pos.line, positions);
    }
  }

  function renumber(list: List, bullet: string, line: number) {
    const oldBullet = list.getBullet();
    const diff = bullet.length - oldBullet.length;
    list.replateBullet(bullet);

    if (diff === 0) {
      return;
    }

    const bulletStart =
      root.getLinePrefix().length + list.getFirstLineIndent().length;
    const oldBulletEnd = bulletStart + oldBullet.length;
    const newBulletEnd = bulletStart + bullet.length;
    for (const pos of positionsByLine.get(line) || []) {
      if (pos.ch >= oldBulletEnd) {
        // Keep the marker's right boundary and its following text together.
        pos.ch += diff;
      } else if (pos.ch > bulletStart) {
        // Positions inside a shortened marker must not move into the text.
        pos.ch = Math.min(pos.ch, newBulletEnd);
      }
    }
  }

  let line = root.getContentStart().line;
  function visit(parent: Root | List) {
    let index: number | null =
      mode === "keep-first-number" ? parent.getOrderedStart() : 1;

    for (const child of parent.getChildren()) {
      if (/\d+\./.test(child.getBullet())) {
        if (index === null) {
          index = parseInt(/\d+/.exec(child.getBullet())[0], 10);
        }
        renumber(child, `${index++}.`, line);
      }

      line += child.getLineCount();
      visit(child);
    }
  }

  visit(root);
  root.replaceSelections(selections);
}

export interface Position {
  ch: number;
  line: number;
}

export interface ListLine {
  text: string;
  from: Position;
  to: Position;
}

export interface Range {
  anchor: Position;
  head: Position;
}

let idSeq = 0;

export class List {
  private id: number;
  private parent: List | null = null;
  private children: List[] = [];
  private notesIndent: string | null = null;
  private lines: string[] = [];
  private orderedStart: number | null | undefined;

  constructor(
    private root: Root,
    private indent: string,
    private bullet: string,
    private optionalCheckbox: string,
    private spaceAfterBullet: string,
    firstLine: string,
    private foldRoot: boolean,
  ) {
    this.id = idSeq++;
    this.lines.push(firstLine);
  }

  getID() {
    return this.id;
  }

  getOrderedStart(): number | null {
    if (this.orderedStart === undefined) {
      const first = this.children.find((child) => /\d+\./.test(child.bullet));
      this.orderedStart = first
        ? parseInt(/\d+/.exec(first.bullet)[0], 10)
        : null;
    }
    return this.orderedStart;
  }

  setOrderedStart(start: number) {
    this.orderedStart = start;
  }

  private preserveOrderedStart() {
    // Reordering must not change a level's start before its first lazy read.
    if (this.root.getOrderedListRenumbering() === "keep-first-number") {
      this.getOrderedStart();
    }
  }

  getNotesIndent(): string | null {
    return this.notesIndent;
  }

  setNotesIndent(notesIndent: string) {
    if (this.notesIndent !== null) {
      throw new Error(`Notes indent already provided`);
    }
    this.notesIndent = notesIndent;
  }

  addLine(text: string) {
    if (this.notesIndent === null) {
      throw new Error(
        `Unable to add line, notes indent should be provided first`,
      );
    }

    this.lines.push(text);
  }

  replaceLines(lines: string[]) {
    if (lines.length > 1 && this.notesIndent === null) {
      throw new Error(
        `Unable to add line, notes indent should be provided first`,
      );
    }

    this.lines = lines;
  }

  getLineCount() {
    return this.lines.length;
  }

  getRoot() {
    return this.root;
  }

  getChildren() {
    return this.children.concat();
  }

  getLinesInfo(): ListLine[] {
    const startLine = this.root.getContentLinesRangeOf(this)[0];

    return this.lines.map((row, i) => {
      const line = startLine + i;
      const startCh =
        i === 0
          ? this.getContentStartCh()
          : this.root.getLinePrefix().length + this.notesIndent.length;
      const endCh = startCh + row.length;

      return {
        text: row,
        from: { line, ch: startCh },
        to: { line, ch: endCh },
      };
    });
  }

  getLines(): string[] {
    return this.lines.concat();
  }

  getFirstLineContentStart() {
    const startLine = this.root.getContentLinesRangeOf(this)[0];

    return {
      line: startLine,
      ch: this.getContentStartCh(),
    };
  }

  getFirstLineContentStartAfterCheckbox() {
    const startLine = this.root.getContentLinesRangeOf(this)[0];

    return {
      line: startLine,
      ch: this.getContentStartCh() + this.getCheckboxLength(),
    };
  }

  getLastLineContentEnd() {
    const endLine = this.root.getContentLinesRangeOf(this)[1];
    const endCh =
      this.lines.length === 1
        ? this.getContentStartCh() + this.lines[0].length
        : this.root.getLinePrefix().length +
          this.notesIndent.length +
          this.lines[this.lines.length - 1].length;

    return {
      line: endLine,
      ch: endCh,
    };
  }

  getContentEndIncludingChildren() {
    return this.getLastChild().getLastLineContentEnd();
  }

  private getLastChild() {
    if (this.isEmpty()) {
      return this;
    }

    let lastChild = this.children.last();

    while (!lastChild.isEmpty()) {
      lastChild = lastChild.getChildren().last();
    }

    return lastChild;
  }

  private getContentStartCh() {
    return (
      this.root.getLinePrefix().length +
      this.indent.length +
      this.bullet.length +
      1
    );
  }

  isFolded(): boolean {
    if (this.foldRoot) {
      return true;
    }

    if (this.parent) {
      return this.parent.isFolded();
    }

    return false;
  }

  isFoldRoot() {
    return this.foldRoot;
  }

  getTopFoldRoot() {
    let tmp = this.parent;
    let foldRoot: List | null = this.isFoldRoot() ? this : null;
    while (tmp) {
      if (tmp.isFoldRoot()) {
        foldRoot = tmp;
      }
      tmp = tmp.parent;
    }
    return foldRoot;
  }

  getLevel(): number {
    if (!this.parent) {
      return 0;
    }

    return this.parent.getLevel() + 1;
  }

  unindentContent(from: number, till: number) {
    this.indent = this.indent.slice(0, from) + this.indent.slice(till);
    if (this.notesIndent !== null) {
      this.notesIndent =
        this.notesIndent.slice(0, from) + this.notesIndent.slice(till);
    }

    for (const child of this.children) {
      child.unindentContent(from, till);
    }
  }

  indentContent(indentPos: number, indentChars: string) {
    this.indent =
      this.indent.slice(0, indentPos) +
      indentChars +
      this.indent.slice(indentPos);
    if (this.notesIndent !== null) {
      this.notesIndent =
        this.notesIndent.slice(0, indentPos) +
        indentChars +
        this.notesIndent.slice(indentPos);
    }

    for (const child of this.children) {
      child.indentContent(indentPos, indentChars);
    }
  }

  reindentContent(indent: string) {
    const oldIndent = this.indent;
    const oldColumns = getIndentColumns(oldIndent);
    const tabStopsChanged = oldColumns % 4 !== getIndentColumns(indent) % 4;
    const reindent = (current: string) => {
      const suffix = current.slice(oldIndent.length);
      // Moving a prefix across a tab stop must not change the relative depth
      // of descendants, notes, or additional indentation inside fenced code.
      return (
        indent +
        (tabStopsChanged && suffix.includes("\t")
          ? " ".repeat(getIndentColumns(current) - oldColumns)
          : suffix)
      );
    };
    const visit = (list: List) => {
      list.indent = reindent(list.indent);
      if (list.notesIndent !== null) {
        const oldNotesIndent = list.notesIndent;
        const notesIndent = reindent(oldNotesIndent);
        list.lines = list.lines.map((line, i) => {
          if (i === 0) return line;
          const leading = /^[ \t]*/.exec(line)[0];
          return (
            reindent(oldNotesIndent + leading).slice(notesIndent.length) +
            line.slice(leading.length)
          );
        });
        list.notesIndent = notesIndent;
      }
      for (const child of list.children) visit(child);
    };
    visit(this);
  }

  getFirstLineIndent() {
    return this.indent;
  }

  getBullet() {
    return this.bullet;
  }

  getSpaceAfterBullet() {
    return this.spaceAfterBullet;
  }

  getCheckboxLength() {
    return this.optionalCheckbox.length;
  }

  replateBullet(bullet: string) {
    this.bullet = bullet;
  }

  getParent() {
    return this.parent;
  }

  addBeforeAll(list: List) {
    this.preserveOrderedStart();
    this.children.unshift(list);
    list.parent = this;
  }

  addAfterAll(list: List) {
    this.children.push(list);
    list.parent = this;
  }

  removeChild(list: List) {
    this.preserveOrderedStart();
    const i = this.children.indexOf(list);
    this.children.splice(i, 1);
    list.parent = null;
  }

  addBefore(before: List, list: List) {
    this.preserveOrderedStart();
    const i = this.children.indexOf(before);
    this.children.splice(i, 0, list);
    list.parent = this;
  }

  addAfter(before: List, list: List) {
    this.preserveOrderedStart();
    const i = this.children.indexOf(before);
    this.children.splice(i + 1, 0, list);
    list.parent = this;
  }

  getPrevSiblingOf(list: List) {
    const i = this.children.indexOf(list);
    return i > 0 ? this.children[i - 1] : null;
  }

  getNextSiblingOf(list: List) {
    const i = this.children.indexOf(list);
    return i >= 0 && i < this.children.length ? this.children[i + 1] : null;
  }

  isEmpty() {
    return this.children.length === 0;
  }

  print() {
    let res = "";
    const linePrefix = this.root.getLinePrefix();

    for (let i = 0; i < this.lines.length; i++) {
      res += linePrefix;
      res +=
        i === 0
          ? this.indent + this.bullet + this.spaceAfterBullet
          : this.notesIndent;
      res += this.lines[i];
      res += "\n";
    }

    for (const child of this.children) {
      res += child.print();
    }

    return res;
  }

  clone(newRoot: Root) {
    const clone = new List(
      newRoot,
      this.indent,
      this.bullet,
      this.optionalCheckbox,
      this.spaceAfterBullet,
      "",
      this.foldRoot,
    );
    clone.id = this.id;
    clone.lines = this.lines.concat();
    clone.notesIndent = this.notesIndent;
    clone.orderedStart = this.orderedStart;
    for (const child of this.children) {
      clone.addAfterAll(child.clone(newRoot));
    }

    return clone;
  }
}

export class Root {
  private rootList = new List(this, "", "", "", "", "", false);
  private selections: Range[] = [];

  constructor(
    private start: Position,
    private end: Position,
    selections: Range[],
    private orderedListRenumbering: OrderedListRenumbering = "start-from-1",
    private linePrefix: string = "",
  ) {
    this.replaceSelections(selections);
  }

  getLinePrefix() {
    return this.linePrefix;
  }

  getOrderedListRenumbering() {
    return this.orderedListRenumbering;
  }

  getOrderedStart() {
    return this.rootList.getOrderedStart();
  }

  getRootList() {
    return this.rootList;
  }

  getContentRange(): [Position, Position] {
    return [this.getContentStart(), this.getContentEnd()];
  }

  getContentStart(): Position {
    return { ...this.start };
  }

  getContentEnd(): Position {
    return { ...this.end };
  }

  getSelections(): Range[] {
    return this.selections.map((s) => ({
      anchor: { ...s.anchor },
      head: { ...s.head },
    }));
  }

  hasSingleCursor() {
    if (!this.hasSingleSelection()) {
      return false;
    }

    const selection = this.selections[0];

    return (
      selection.anchor.line === selection.head.line &&
      selection.anchor.ch === selection.head.ch
    );
  }

  hasSingleSelection() {
    return this.selections.length === 1;
  }

  getSelection() {
    const selection = this.selections[this.selections.length - 1];

    const from =
      selection.anchor.ch > selection.head.ch
        ? selection.head.ch
        : selection.anchor.ch;
    const to =
      selection.anchor.ch > selection.head.ch
        ? selection.anchor.ch
        : selection.head.ch;

    return {
      ...selection,
      from,
      to,
    };
  }

  getCursor() {
    return { ...this.selections[this.selections.length - 1].head };
  }

  replaceCursor(cursor: Position) {
    this.selections = [{ anchor: cursor, head: cursor }];
  }

  replaceSelections(selections: Range[]) {
    if (selections.length < 1) {
      throw new Error(`Unable to create Root without selections`);
    }
    this.selections = selections;
  }

  getListUnderCursor(): List {
    return this.getListUnderLine(this.getCursor().line);
  }

  getListUnderLine(line: number) {
    if (line < this.start.line || line > this.end.line) {
      return;
    }

    let result: List = null;
    let index: number = this.start.line;

    const visitArr = (ll: List[]) => {
      for (const l of ll) {
        const listFromLine = index;
        const listTillLine = listFromLine + l.getLineCount() - 1;

        if (line >= listFromLine && line <= listTillLine) {
          result = l;
        } else {
          index = listTillLine + 1;
          visitArr(l.getChildren());
        }
        if (result !== null) {
          return;
        }
      }
    };

    visitArr(this.rootList.getChildren());

    return result;
  }

  getContentLinesRangeOf(list: List): [number, number] | null {
    let result: [number, number] | null = null;
    let line: number = this.start.line;

    const visitArr = (ll: List[]) => {
      for (const l of ll) {
        const listFromLine = line;
        const listTillLine = listFromLine + l.getLineCount() - 1;

        if (l === list) {
          result = [listFromLine, listTillLine];
        } else {
          line = listTillLine + 1;
          visitArr(l.getChildren());
        }

        if (result !== null) {
          return;
        }
      }
    };

    visitArr(this.rootList.getChildren());

    return result;
  }

  getChildren() {
    return this.rootList.getChildren();
  }

  print() {
    let res = "";

    for (const child of this.rootList.getChildren()) {
      res += child.print();
    }

    return res.replace(/\n$/, "");
  }

  clone() {
    const clone = new Root(
      { ...this.start },
      { ...this.end },
      this.getSelections(),
      this.orderedListRenumbering,
      this.linePrefix,
    );
    clone.rootList = this.rootList.clone(clone);
    return clone;
  }
}

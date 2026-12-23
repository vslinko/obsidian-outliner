/* eslint-disable @typescript-eslint/no-explicit-any */
import { makeEditor, makeLogger, makeSettings } from "../../__mocks__";
import { MyEditorRange, getEditorFromState } from "../../editor";
import { Parser } from "../../services/Parser";
import { VerticalLines } from "../VerticalLines";

jest.mock("obsidian", () => ({}), { virtual: true });
jest.mock("../../editor", () => ({ getEditorFromState: jest.fn() }));

// Only the DOM surface used by VerticalLines; layout is supplied by the view.
function makeElement(doc = (globalThis as any).document): any {
  return {
    ownerDocument: doc,
    win: doc?.defaultView,
    children: [],
    createDiv({ cls }: { cls: string }) {
      const child = makeElement(this.ownerDocument);
      child.classList.add(cls);
      this.appendChild(child);
      return child;
    },
    setCssStyles(styles: object) {
      Object.assign(this.style, styles);
    },
    show() {
      delete this.style.display;
    },
    hide() {
      this.style.display = "none";
    },
    style: {},
    dataset: {},
    classList: {
      add: jest.fn(),
      remove: jest.fn(),
      contains: () => false,
    },
    offsetTop: 24,
    offsetLeft: 0,
    clientHeight: 200,
    closest: jest.fn((): null => null),
    querySelector: jest.fn((): null => null),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    appendChild(child: any) {
      this.children.push(child);
      child.parentElement = this;
    },
    removeChild(child: any) {
      this.children.splice(this.children.indexOf(child), 1);
    },
    get firstElementChild() {
      return this.children[0];
    },
  };
}

async function prepareLines(
  editorReady = true,
  doc = (globalThis as any).document,
  text = "- first\n  - nested\n    - leaf\n- second\n  - sibling leaf",
) {
  const lines = text.split("\n");
  const offsets = lines.map((_, i) =>
    lines.slice(0, i).reduce((sum, line) => sum + line.length + 1, 0),
  );
  const editor = Object.assign(
    makeEditor({ text, cursor: { line: 0, ch: 0 } }),
    {
      posToOffset: ({ line, ch }: { line: number; ch: number }) =>
        offsets[line] + ch,
      offsetToPos: (offset: number) => {
        const line = offsets.findLastIndex((start) => start <= offset);
        return { line, ch: offset - offsets[line] };
      },
      getZoomRange: jest.fn((): MyEditorRange | null => null),
    },
  );
  jest
    .mocked(getEditorFromState)
    .mockReturnValue(editorReady ? (editor as any) : null);
  const settings = Object.assign(makeSettings(), {
    verticalLines: true,
    onChange: jest.fn(),
    removeCallback: jest.fn(),
  });
  const plugin = { registerEditorExtension: jest.fn() };
  const feature = new VerticalLines(
    plugin as any,
    settings,
    { isDefaultThemeEnabled: () => true } as any,
    new Parser(makeLogger(), settings),
  );
  await feature.load();

  const sizer = makeElement();
  const contentContainer = makeElement();
  const contentDOM = makeElement();
  sizer.appendChild(contentContainer);
  contentContainer.appendChild(contentDOM);
  contentDOM.appendChild(makeElement());
  const view = {
    state: {},
    dom: makeElement(doc),
    scrollDOM: makeElement(),
    contentDOM,
    viewport: { from: 0, to: text.length },
    viewportLineBlocks: [{}],
    visibleRanges: [{ from: 0, to: text.length }],
    coordsAtPos: jest.fn((offset: number): any => {
      const { ch } = editor.offsetToPos(offset);
      return { left: 100 + ch * 8, right: 100 + ch * 8 };
    }),
    domAtPos: jest.fn((): any => ({
      node: { parentElement: null },
      offset: 0,
    })),
    lineBlockAt: (offset: number) => {
      const { line } = editor.offsetToPos(offset);
      return { top: line * 20, bottom: (line + 1) * 20 };
    },
  };
  const extension = plugin.registerEditorExtension.mock.calls[0][0];
  const value = extension.create(view);
  const container = view.dom.children[0].children[0];
  const visibleLines = () =>
    container.children.filter((line: any) => line.style.display !== "none");
  const redraw = (update: object = { geometryChanged: true }) => {
    value.update(update);
    jest.advanceTimersByTime(0);
  };
  const destroy = async () => {
    value.destroy();
    await feature.unload();
  };

  return { view, value, editor, offsets, visibleLines, redraw, destroy };
}

describe("vertical lines tolerate unavailable coordinates (#601)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (globalThis as any).window = globalThis;
    (globalThis as any).document = {
      defaultView: globalThis,
      body: makeElement(),
    };
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    delete (globalThis as any).window;
    delete (globalThis as any).document;
    jest.clearAllMocks();
  });

  test("calibrates Live Preview marker spacing, retains it while scrolling, and clears it in Source", async () => {
    const test = await prepareLines();
    test.view.dom.closest.mockReturnValue(test.view.dom);
    jest.advanceTimersByTime(0);
    expect(test.visibleLines()[0].style.marginLeft).toBe("");

    // Moving off the only active/raw marker can reveal a painted bullet
    // without changing the document, viewport, or editor geometry.
    test.view.contentDOM.querySelector.mockReturnValue({
      getBoundingClientRect: () => ({ left: 388, width: 5.78125 }),
      closest: () => ({
        getBoundingClientRect: () => ({ left: 376 }),
      }),
    });
    test.redraw({ selectionSet: true, transactions: [] });
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "16px",
      "0px",
    ]);
    expect(
      test.visibleLines().map((line: any) => line.style.marginLeft),
    ).toEqual(["12.390625px", "12.390625px", "12.390625px"]);

    test.view.contentDOM.querySelector.mockReturnValue(null);
    test.redraw({ viewportChanged: true });
    expect(test.visibleLines()[0].style.marginLeft).toBe("12.390625px");

    test.view.dom.closest.mockReturnValue(null);
    test.redraw({ geometryChanged: true });
    expect(
      test.visibleLines().map((line: any) => line.style.marginLeft),
    ).toEqual(["", "", ""]);
    await test.destroy();
  });

  test("creates overlays and schedules recalculation in the editor's popout window", async () => {
    const win = {
      setTimeout: jest.fn((callback: () => void, delay: number) =>
        setTimeout(callback, delay),
      ),
      clearTimeout: jest.fn((timer: ReturnType<typeof setTimeout>) =>
        clearTimeout(timer),
      ),
    };
    const doc = { defaultView: win };
    const fixture = await prepareLines(true, doc);
    expect(win.setTimeout).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(0);
    const scroller = fixture.view.dom.children[0];
    const container = scroller.children[0];
    expect(scroller.ownerDocument).toBe(doc);
    expect(container.ownerDocument).toBe(doc);
    expect(fixture.visibleLines()).toHaveLength(3);
    expect(
      fixture.visibleLines().every((line: any) => line.ownerDocument === doc),
    ).toBe(true);
    fixture.value.update({ geometryChanged: true });
    await fixture.destroy();
    expect(win.clearTimeout).toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("destroy cancels the editor-readiness retry in its owning window", async () => {
    const win = {
      setTimeout: jest.fn((callback: () => void, delay: number) =>
        setTimeout(callback, delay),
      ),
      clearTimeout: jest.fn((timer: ReturnType<typeof setTimeout>) =>
        clearTimeout(timer),
      ),
    };
    const fixture = await prepareLines(false, { defaultView: win });
    expect(jest.getTimerCount()).toBe(2); // Readiness retry + body interval.
    const lookupCount = jest.mocked(getEditorFromState).mock.calls.length;
    await fixture.destroy();
    expect(jest.getTimerCount()).toBe(0);
    jest.runOnlyPendingTimers();
    expect(getEditorFromState).toHaveBeenCalledTimes(lookupCount);
  });

  test.each([1, 2])(
    "preserves guide alignment when lines above viewport line %i are unmeasurable",
    async (firstVisibleLine) => {
      const test = await prepareLines();
      const visibleFrom = test.offsets[firstVisibleLine];
      test.view.viewport.from = visibleFrom;
      test.view.visibleRanges[0].from = visibleFrom;
      const measure = test.view.coordsAtPos.getMockImplementation();
      test.view.coordsAtPos.mockImplementation((offset: number) =>
        offset < visibleFrom ? null : measure(offset),
      );

      expect(() => jest.advanceTimersByTime(0)).not.toThrow();
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
        "0px",
        "16px",
        "0px",
      ]);
      expect(test.visibleLines()[0].style.top).toBe("-20px");
      // No retry timer is needed (only the body interval).
      expect(jest.getTimerCount()).toBe(1);
      await test.destroy();
      expect(jest.getTimerCount()).toBe(0);
    },
  );

  test.each([0, 1])(
    "preserves nested guides with a retained selection on ancestor %i outside the viewport",
    async (retainedLine) => {
      const text = "- first\n  - nested\n    - leaf\n    - another leaf";
      const test = await prepareLines(true, undefined, text);
      jest.advanceTimersByTime(0);
      const lefts = () =>
        test.visibleLines().map((line: any) => line.style.left);
      expect(lefts()).toEqual(["0px", "16px"]);

      const visibleFrom = test.offsets[2];
      test.view.viewport.from = visibleFrom;
      test.view.visibleRanges = [
        {
          from: test.offsets[retainedLine],
          to: test.offsets[retainedLine + 1] - 1,
        },
        { from: visibleFrom, to: text.length },
      ];
      const measure = test.view.coordsAtPos.getMockImplementation();
      test.view.coordsAtPos.mockImplementation((offset: number) =>
        test.view.visibleRanges.some(
          ({ from, to }) => offset >= from && offset <= to,
        )
          ? measure(offset)
          : null,
      );

      test.redraw({ viewportChanged: true });
      expect(lefts()).toEqual(["0px", "16px"]);
      expect(
        test
          .visibleLines()
          .every((line: any) => !line.style.height.includes("NaN")),
      ).toBe(true);
      // Dropping the retained selection range must not move either guide.
      test.view.visibleRanges.shift();
      test.redraw({ viewportChanged: true });
      expect(lefts()).toEqual(["0px", "16px"]);
      await test.destroy();
    },
  );

  test.each(["origin", "edge", "both"])(
    "null fallback %s preserves other branches and restores on the next update",
    async (missing) => {
      const test = await prepareLines();
      const visibleFrom = test.offsets[2];
      test.view.viewport.from = visibleFrom;
      test.view.visibleRanges[0].from = visibleFrom;
      const measure = test.view.coordsAtPos.getMockImplementation();
      const originOffset = visibleFrom;
      const edgeOffset = visibleFrom + 2;
      test.view.coordsAtPos.mockImplementation((offset: number) => {
        if (
          offset < visibleFrom ||
          (missing !== "edge" && offset === originOffset) ||
          (missing !== "origin" && offset === edgeOffset)
        ) {
          return null;
        }
        return measure(offset);
      });

      expect(() => jest.advanceTimersByTime(0)).not.toThrow();
      expect(test.view.coordsAtPos).toHaveBeenCalledWith(originOffset, -1);
      expect(test.view.coordsAtPos).toHaveBeenCalledWith(edgeOffset, -1);
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
        "0px",
        "0px",
      ]);
      expect(
        test
          .visibleLines()
          .every((line: any) => !line.style.height.includes("NaN")),
      ).toBe(true);
      test.view.coordsAtPos.mockImplementation((offset: number) =>
        offset < visibleFrom ? null : measure(offset),
      );
      for (const reason of ["geometryChanged", "viewportChanged"]) {
        expect(() => test.redraw({ [reason]: true })).not.toThrow();
        expect(test.visibleLines().map((line: any) => line.style.left)).toEqual(
          ["0px", "16px", "0px"],
        );
      }
      await test.destroy();
    },
  );

  const longBranch = [
    "- first",
    "  - nested",
    "    - " + "long ".repeat(30),
    "    - short",
    "- second",
    "  - sibling leaf",
  ].join("\n");

  test.each([false, true])(
    "finds a later rendered prefix after a partial first line (gapped=%s)",
    async (gapped) => {
      const test = await prepareLines(true, undefined, longBranch);
      const visibleFrom = test.offsets[2] + 50;
      test.view.viewport.from = test.offsets[2];
      test.view.visibleRanges = gapped
        ? [
            { from: visibleFrom, to: visibleFrom + 20 },
            { from: test.offsets[3], to: longBranch.length },
          ]
        : [{ from: visibleFrom, to: longBranch.length }];
      const measure = test.view.coordsAtPos.getMockImplementation();
      test.view.coordsAtPos.mockImplementation((offset: number) =>
        test.view.visibleRanges.some(
          ({ from, to }) => offset >= from && offset <= to,
        )
          ? measure(offset)
          : null,
      );

      expect(() => jest.advanceTimersByTime(0)).not.toThrow();
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
        "0px",
        "16px",
        "0px",
      ]);
      expect(test.view.coordsAtPos).toHaveBeenCalledWith(test.offsets[3], -1);
      expect(test.view.coordsAtPos).toHaveBeenCalledWith(
        test.offsets[3] + 2,
        -1,
      );
      await test.destroy();
    },
  );

  test("does not borrow a rendered prefix beyond the branch or zoom boundary", async () => {
    const test = await prepareLines(true, undefined, longBranch);
    const visibleFrom = test.offsets[2] + 50;
    test.view.viewport.from = test.offsets[2];
    test.view.visibleRanges[0].from = visibleFrom;
    const measure = test.view.coordsAtPos.getMockImplementation();
    test.view.coordsAtPos.mockImplementation((offset: number) =>
      offset < test.offsets[4] ? null : measure(offset),
    );
    expect(() => jest.advanceTimersByTime(0)).not.toThrow();
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "0px",
    ]);
    // The following branch has a matching prefix, but cannot anchor the first.
    expect(test.view.coordsAtPos).not.toHaveBeenCalledWith(test.offsets[5], -1);

    test.view.coordsAtPos.mockImplementation((offset: number) =>
      offset < visibleFrom ? null : measure(offset),
    );
    test.editor.getZoomRange.mockReturnValue({
      from: { line: 2, ch: 50 },
      to: { line: 3, ch: 0 },
    });
    test.redraw();
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
    ]);
    test.editor.getZoomRange.mockReturnValue({
      from: { line: 2, ch: 50 },
      to: { line: 3, ch: "    - short".length },
    });
    test.redraw();
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "16px",
    ]);
    await test.destroy();
  });

  test.each(["viewportChanged", "geometryChanged"])(
    "restores actual line elements on %s when coordinates become available",
    async (reason) => {
      const test = await prepareLines();
      jest.advanceTimersByTime(0);
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
        "0px",
        "16px",
        "0px",
      ]);

      test.view.coordsAtPos.mockReturnValueOnce(null);
      expect(() => test.redraw({ [reason]: true })).not.toThrow();
      expect(test.visibleLines()).toHaveLength(1);

      test.redraw({ [reason]: true });
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
        "0px",
        "16px",
        "0px",
      ]);
      expect(test.visibleLines().every((line: any) => line.style.height)).toBe(
        true,
      );
      await test.destroy();
    },
  );

  test("null at a nested item preserves the other lines and their alignment", async () => {
    const test = await prepareLines();
    const measure = test.view.coordsAtPos.getMockImplementation();
    test.view.coordsAtPos.mockImplementation((offset: number) =>
      offset === test.offsets[1] + 2 ? null : measure(offset),
    );
    expect(() => jest.advanceTimersByTime(0)).not.toThrow();
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "0px",
    ]);
    test.view.coordsAtPos.mockImplementation(measure);
    test.redraw();
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "16px",
      "0px",
    ]);
    await test.destroy();
  });

  test.each([
    ["- first\n    continuation", ["0px"]],
    ["- first\n    continuation\n    \n    another paragraph", ["0px"]],
    ["- first\n  - nested\n    continuation", ["0px", "16px"]],
    ["- first\n    continuation\n  - nested", ["0px"]],
    ["- first\n- second", []],
  ])(
    "continuations use the existing guide once: %s (#483)",
    async (text, lefts) => {
      const test = await prepareLines(true, undefined, text);
      jest.advanceTimersByTime(0);
      expect(test.visibleLines().map((line: any) => line.style.left)).toEqual(
        lefts,
      );
      expect(test.visibleLines().every((line: any) => line.style.height)).toBe(
        true,
      );
      await test.destroy();
    },
  );

  test("a nested continuation keeps its guide when its ancestors scroll offscreen (#483)", async () => {
    const test = await prepareLines(
      true,
      undefined,
      "- first\n  - nested\n    continuation\n- second",
    );
    const visibleFrom = test.offsets[2];
    test.view.viewport.from = visibleFrom;
    test.view.visibleRanges[0].from = visibleFrom;
    const measure = test.view.coordsAtPos.getMockImplementation();
    test.view.coordsAtPos.mockImplementation((offset: number) =>
      offset < visibleFrom ? null : measure(offset),
    );

    jest.advanceTimersByTime(0);
    expect(test.visibleLines().map((line: any) => line.style.left)).toEqual([
      "0px",
      "16px",
    ]);
    expect(
      test.visibleLines().every((line: any) => line.style.top === "-20px"),
    ).toBe(true);
    await test.destroy();
  });

  test.each([
    ["both ancestors", 2, "        - leaf"],
    ["both ancestors of a continuation", 2, "      continuation"],
    ["only the root", 1, "      continuation"],
  ])(
    "keeps the width of padded indent units with %s offscreen (#668)",
    async (_, firstVisibleLine, lastLine) => {
      const test = await prepareLines(
        true,
        undefined,
        "- first\n    - nested\n" + lastLine,
      );
      let visibleFrom = 0;
      // Each unit has four 4px spaces in a 36px box. The side before a unit
      // boundary is the last space's edge, not the edge of the box.
      test.view.coordsAtPos.mockImplementation(
        (offset: number, side?: number) => {
          if (offset < visibleFrom) {
            return null;
          }
          const { ch } = test.editor.offsetToPos(offset);
          const x = 100 + (ch / 4) * 36 - (side === -1 && ch > 0 ? 20 : 0);
          return { left: x, right: x };
        },
      );
      test.view.domAtPos.mockReturnValue({
        node: {
          textContent: "    ",
          parentElement: {
            closest: () => ({ getBoundingClientRect: () => ({ right: 136 }) }),
          },
        },
        offset: 4,
      });
      jest.advanceTimersByTime(0);
      const lefts = () =>
        test.visibleLines().map((line: any) => line.style.left);
      expect(lefts()).toEqual(["0px", "36px"]);

      visibleFrom = test.offsets[firstVisibleLine];
      test.view.viewport.from = visibleFrom;
      test.view.visibleRanges[0].from = visibleFrom;
      test.redraw({ viewportChanged: true });
      expect(lefts()).toEqual(["0px", "36px"]);
      await test.destroy();
    },
  );

  test("all null coordinates leave no visible lines and a later update restores them", async () => {
    const test = await prepareLines();
    const measure = test.view.coordsAtPos.getMockImplementation();
    test.view.coordsAtPos.mockReturnValue(null);
    expect(() => jest.advanceTimersByTime(0)).not.toThrow();
    expect(test.visibleLines()).toHaveLength(0);
    test.view.coordsAtPos.mockImplementation(measure);
    test.redraw();
    expect(test.visibleLines()).toHaveLength(3);
    await test.destroy();
  });
});

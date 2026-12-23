import { writeFile } from "node:fs/promises";

import NativeInput from "../../../tests/jest/native-input";

describe("ArrowDown out of a folded parent (#549), real Obsidian", () => {
  const native = new NativeInput();
  const parent =
    '- For each, ask yourself, "If this were the only thing I accomplished today, would I be satisfied with my day?"';
  const children = ["    - Hidden child alpha", "    - Hidden child beta"];
  const next = "- Block out 2-3 hours to focus on one of them.";

  beforeEach(async () => {
    await resetSettings();
    await applyState("- parent|\n    - child");
    await getNativeListTarget({ line: 0, kind: "fold" });
    await nativeInput({ action: "editorSetup" });
    const connection = await native.find("main");
    await connection.evaluate(`(() => {
      const dom = app.workspace.activeEditor.editor.cm.contentDOM;
      dom.dataset.foldedArrowOldStyle = dom.style.cssText;
      // Make wrapping deterministic, independent of the test runner window.
      dom.style.width = "640px";
      dom.style.maxWidth = "640px";
    })()`);
  });

  afterEach(async () => {
    try {
      const connection = await native.find("main");
      await connection.evaluate(`(() => {
        const dom = app.workspace.activeEditor.editor.cm.contentDOM;
        dom.style.cssText = dom.dataset.foldedArrowOldStyle;
        delete dom.dataset.foldedArrowOldStyle;
      })()`);
    } finally {
      native.close();
      try {
        await nativeInput({ action: "editorRestore" });
      } finally {
        await nativeInput({ action: "reset" });
        await resetSettings();
        await getListGuideSnapshot({ source: false });
      }
    }
  });

  async function click(point: NativePoint) {
    await nativeInput({ action: "move", ...point });
    await nativeInput({ action: "down", ...point });
    await nativeInput({ action: "up", ...point });
  }

  async function snapshot(stage: string) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const rendered = await nativeInput({ action: "editorSnapshot" });
    const state = await getCurrentState();
    console.log("#549", stage, JSON.stringify({ rendered, state }));
    // Optional evidence output, not needed to run the test in CI.
    if (process.env.OUTLINER_TEST_ARTIFACTS) {
      const connection = await native.find("main");
      const { data } = await connection.send("Page.captureScreenshot");
      await writeFile(
        `${process.env.OUTLINER_TEST_ARTIFACTS}/${stage}.json`,
        JSON.stringify({ rendered, state }, null, 2),
      );
      await writeFile(
        `${process.env.OUTLINER_TEST_ARTIFACTS}/${stage}.png`,
        Buffer.from(data, "base64"),
      );
    }
    return { rendered, state };
  }

  test.each([false, true])(
    "one Down reaches the next visible block, source=%s",
    async (source) => {
      await getListGuideSnapshot({ source });
      const value = [parent, ...children, next].join("\n");
      await applyState(value.replace("yourself", "your|self"));
      await selectTestEditor({ window: "main", focus: true });
      expect(
        (await snapshot(`expanded-${source}`)).rendered.renderedText,
      ).toContain("Hidden child alpha");
      await click((await getNativeListTarget({ line: 0, kind: "fold" })).point);
      const folded = await snapshot(`folded-${source}`);
      expect(folded.state.folds).toEqual([0]);
      expect(folded.rendered.renderedText).not.toContain("Hidden child");
      expect(folded.rendered.renderedText).toContain("Block out");

      const connection = await native.find("main");
      const point = await connection.evaluate(`(() => {
        const view = app.workspace.activeEditor.editor.cm;
        const start = view.coordsAtPos(2);
        const end = view.coordsAtPos(${parent.length});
        const caret = view.coordsAtPos(55);
        return {
          wrapped: end.top > start.top,
          x: caret.left + 1, y: (caret.top + caret.bottom) / 2,
        };
      })()`);
      expect(point.wrapped).toBe(true);
      await click(point);
      const before = await snapshot(`before-${source}`);
      expect(before.rendered).toMatchObject({
        focused: true,
        livePreview: !source,
        vimMode: false,
      });
      expect(before.state.selections).toEqual([
        { anchor: { line: 0, ch: 55 }, head: { line: 0, ch: 55 } },
      ]);
      expect(before.state.folds).toEqual([0]);
      await nativeInput({ action: "arrowDown" });
      const after = await snapshot(`after-${source}`);
      expect(after.state.value).toBe(value);
      expect(after.state.folds).toEqual([0]);
      expect(after.rendered.renderedText).not.toContain("Hidden child");
      expect(after.state.selections).toHaveLength(1);
      expect(after.state.selections[0].head.line).toBe(3);
      expect(after.state.selections[0].anchor).toEqual(
        after.state.selections[0].head,
      );
    },
    15000,
  );

  test.each(
    [false, true].flatMap((source) =>
      [
        "visible-row",
        "end-of-document",
        "sticking-off",
        "unfolded",
        "paragraph",
      ].map((variant) => ({ source, variant })),
    ),
  )(
    "preserves $variant behavior, source=$source",
    async ({ source, variant }) => {
      await getListGuideSnapshot({ source });
      const following = variant === "paragraph" ? "Following paragraph" : next;
      const value = [
        parent,
        ...children,
        ...(variant === "end-of-document" ? [] : [following]),
      ].join("\n");
      if (variant === "sticking-off") {
        await setSetting({ k: "stickCursor", v: "never" });
      }
      await applyState(value.replace("yourself", "your|self"));
      await selectTestEditor({ window: "main", focus: true });
      if (variant !== "unfolded") {
        await click(
          (await getNativeListTarget({ line: 0, kind: "fold" })).point,
        );
      }
      const column = variant === "visible-row" ? 2 : 55;
      const connection = await native.find("main");
      await click(
        await connection.evaluate(`(() => {
        const rect = app.workspace.activeEditor.editor.cm.coordsAtPos(${column});
        return { x: rect.left + 1, y: (rect.top + rect.bottom) / 2 };
      })()`),
      );
      const before = await snapshot(`${variant}-before-${source}`);
      expect(before.state.selections[0].head).toEqual({ line: 0, ch: column });
      await nativeInput({ action: "arrowDown" });
      const after = await snapshot(`${variant}-after-${source}`);
      expect(after.state.value).toBe(value);
      expect(after.state.folds).toEqual(variant === "unfolded" ? [] : [0]);
      expect(after.rendered.renderedText.includes("Hidden child")).toBe(
        variant === "unfolded",
      );
      const caret = after.state.selections[0].head;
      if (variant === "paragraph") {
        expect(caret.line).toBe(3);
      } else if (variant === "sticking-off") {
        expect(caret).toEqual({ line: 2, ch: children[1].length });
      } else {
        expect(caret.line).toBe(0);
        if (variant === "end-of-document") {
          expect(caret.ch).toBe(parent.length);
        }
        if (variant === "visible-row") {
          expect(caret.ch).toBeGreaterThan(column);
          expect(caret.ch).toBeLessThan(parent.length);
          await nativeInput({ action: "arrowUp" });
          expect((await getCurrentState()).selections[0].head).toEqual({
            line: 0,
            ch: column,
          });
          await nativeInput({ action: "arrowRight" });
          expect((await getCurrentState()).selections[0].head.ch).toBe(
            column + 1,
          );
          await nativeInput({ action: "arrowLeft" });
          expect((await getCurrentState()).selections[0].head.ch).toBe(column);
        }
      }
    },
  );

  test.each([false, true])(
    "short folded parent is a passing control, source=%s",
    async (source) => {
      await getListGuideSnapshot({ source });
      await applyState(["- |short", ...children, next]);
      await selectTestEditor({ window: "main", focus: true });
      await click((await getNativeListTarget({ line: 0, kind: "fold" })).point);
      await nativeInput({ action: "arrowDown" });
      const { state, rendered } = await snapshot(`short-${source}`);
      expect(state.folds).toEqual([0]);
      expect(rendered.renderedText).not.toContain("Hidden child");
      expect(state.selections[0].head.line).toBe(3);
    },
  );
});

import NativeInput from "../../../tests/jest/native-input";

const variants = [
  "spaces",
  "tabs",
  "tab-size-4",
  "retained-root",
  "retained-nested",
  "wrapped-gap",
];

test.each(
  variants.flatMap((variant) =>
    [true, false].map((livePreview) => [variant, livePreview] as const),
  ),
)(
  "keeps visible indentation guides aligned after scrolling (%s, Live Preview=%s)",
  async (variant, livePreview) => {
    const native = new NativeInput();
    const indent =
      variant === "tabs" ? "\t" : variant === "tab-size-4" ? "    " : "  ";
    const lines = ["- parent|", indent + "- nested"];
    if (variant === "wrapped-gap") {
      // An indented code continuation isolates line-gap virtualization from
      // Obsidian's native hanging-indent measurements of hidden list prefixes.
      lines.push(indent.repeat(2), indent.repeat(4) + "word ".repeat(18000));
    }
    lines.push(
      ...Array.from(
        { length: 1000 },
        (_, i) => indent.repeat(2) + "- child " + i,
      ),
    );
    try {
      await selectTestEditor({ window: "main" });
      await setSetting({ k: "listLines", v: true });
      await applyState(lines);
      const target = await getNativeListTarget({ line: 0, kind: "bullet" });
      if (target.livePreview !== livePreview) {
        await executeCommandById("editor:toggle-source");
      }

      // The harness defaults to a tab size of 2; this fixture sets it to 4.
      if (variant === "tab-size-4") await native.run({ action: "editorSetup" });
      const connection = await native.find("main");
      const { result, exceptionDetails } = await connection.send(
        "Runtime.evaluate",
        {
          awaitPromise: true,
          returnByValue: true,
          expression: `(async () => {
            const editor = app.workspace.activeEditor.editor;
            const view = editor.cm;
            const variant = ${JSON.stringify(variant)};
            const indent = ${JSON.stringify(indent)};
            const waitForLayout = async () => {
              for (let frame = 0; frame < 8; frame++) {
                await new Promise(requestAnimationFrame);
              }
            };
            const guides = () =>
              Array.from(view.dom.querySelectorAll(".outliner-plugin-list-line"))
                .filter((element) => getComputedStyle(element).display !== "none")
                .map((element) => {
                  const rect = element.getBoundingClientRect();
                  return {
                    left: rect.left, top: rect.top, bottom: rect.bottom,
                    height: rect.height,
                    marginLeft: parseFloat(getComputedStyle(element).marginLeft),
                  };
                });

            view.scrollDOM.scrollTop = 0;
            await waitForLayout();
            const before = guides();
            const caret = variant === "retained-root" ? 0
              : variant === "retained-nested" ? 1
              : variant === "wrapped-gap" ? 4 : 299;
            editor.setCursor({ line: caret, ch: 0 });
            // Let the selection's scroll-into-view settle before scrolling away.
            await waitForLayout();
            if (variant === "wrapped-gap") {
              // CodeMirror's height estimate for an unrendered long line can
              // change during layout. Use the editor's scrolling contract to
              // keep the first short child visible instead of a pixel estimate.
              editor.scrollIntoView({ from: { line: 4, ch: 0 }, to: { line: 4, ch: 0 } }, true);
            } else {
              view.scrollDOM.scrollTop = 6000;
            }
            await waitForLayout();

            const scroller = view.scrollDOM.getBoundingClientRect();
            const samples = [];
            const firstChild = variant === "wrapped-gap" ? 5 : 3;
            const first = Math.max(firstChild, view.state.doc.lineAt(view.viewport.from).number);
            const last = view.state.doc.lineAt(view.viewport.to).number;
            for (let n = first; n <= last && samples.length < 3; n++) {
              const line = view.state.doc.line(n);
              const marker = view.coordsAtPos(line.from + indent.length * 2, 1);
              const origin = view.coordsAtPos(line.from, -1);
              const nested = view.coordsAtPos(line.from + indent.length, 1);
              if (marker && origin && nested && marker.top >= scroller.top && marker.bottom <= scroller.bottom) {
                samples.push({ y: (marker.top + marker.bottom) / 2, anchors: [origin.left, nested.right] });
              }
            }
            const firstVisible = view.visibleRanges[0].from;
            return {
              before, after: guides(), samples,
              scroller: { top: scroller.top, bottom: scroller.bottom },
              parentsMeasured: [1, 2].map((n) =>
                Boolean(view.coordsAtPos(view.state.doc.line(n).from, 1))
              ),
              firstVisibleCh: firstVisible - view.state.doc.lineAt(firstVisible).from,
              viewportFrom: view.viewport.from,
              viewport: view.viewport,
              visibleRanges: view.visibleRanges,
            };
          })()`,
        },
      );

      if (exceptionDetails) throw new Error(JSON.stringify(exceptionDetails));
      const geometry = result.value;
      if (
        geometry.after.length !== 2 ||
        geometry.samples.length !== 3 ||
        (variant === "wrapped-gap" &&
          livePreview &&
          geometry.firstVisibleCh <= indent.length * 4)
      ) {
        console.error("Indentation guide geometry", JSON.stringify(geometry));
      }
      expect(geometry.viewportFrom).toBeGreaterThan(0);
      expect(geometry.parentsMeasured).toEqual([
        variant === "retained-root",
        variant === "retained-nested",
      ]);
      if (variant === "wrapped-gap" && livePreview) {
        expect(geometry.firstVisibleCh).toBeGreaterThan(indent.length * 4);
      }
      expect(geometry.before).toHaveLength(2);
      expect(geometry.after).toHaveLength(2);
      expect(geometry.samples).toHaveLength(3);
      for (let i = 0; i < geometry.after.length; i++) {
        const guide = geometry.after[i];
        expect(guide.height).toBeGreaterThan(0);
        expect(guide.bottom).toBeGreaterThan(geometry.scroller.top);
        expect(guide.top).toBeLessThan(geometry.scroller.bottom);
        expect(
          Math.abs(guide.left - geometry.before[i].left),
        ).toBeLessThanOrEqual(1);
        for (const sample of geometry.samples) {
          expect(guide.top).toBeLessThanOrEqual(sample.y);
          expect(guide.bottom).toBeGreaterThanOrEqual(sample.y);
          // Compare against real child indentation, not just another guide snapshot.
          expect(
            Math.abs(guide.left - sample.anchors[i] - guide.marginLeft),
          ).toBeLessThanOrEqual(1);
        }
      }
      expect((await getCurrentState()).value).toBe(
        lines.join("\n").replace("|", ""),
      );
    } finally {
      await native.run({ action: "editorRestore" });
      native.close();
      await applyState("- |cleanup");
      const target = await getNativeListTarget({ line: 0, kind: "bullet" });
      if (!target.livePreview) await executeCommandById("editor:toggle-source");
      await resetSettings();
    }
  },
  30000,
);

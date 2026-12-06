import NativeInput from "../../../jest/native-input";

test("keeps indentation guides aligned when their parents scroll out of the rendered range", async () => {
  const native = new NativeInput();
  try {
    await selectTestEditor({ window: "main" });
    await setSetting({ k: "listLines", v: true });
    const children = Array.from({ length: 1000 }, (_, i) => "    - child " + i);
    await applyState(["- parent|", "  - nested", ...children]);
    await getNativeListTarget({ line: 0, kind: "bullet" });

    const connection = await native.find("main");
    const { result, exceptionDetails } = await connection.send(
      "Runtime.evaluate",
      {
        awaitPromise: true,
        returnByValue: true,
        expression: `(async () => {
          const editor = app.workspace.activeEditor.editor;
          const view = editor.cm;
          const waitForLayout = async () => {
            for (let frame = 0; frame < 4; frame++) {
              await new Promise(requestAnimationFrame);
            }
          };
          const guidePositions = () =>
            Array.from(view.dom.querySelectorAll(".outliner-plugin-list-line"))
              .filter((element) => element.style.display === "block")
              .map((element) => element.getBoundingClientRect().left);

          view.scrollDOM.scrollTop = 0;
          await waitForLayout();
          const before = guidePositions();

          editor.setCursor({ line: 299, ch: 13 });
          view.scrollDOM.scrollTop = 6000;
          await waitForLayout();
          return {
            before,
            after: guidePositions(),
            parentsMeasured: [1, 2].map((line) =>
              Boolean(view.coordsAtPos(view.state.doc.line(line).from, 1))
            ),
            viewportFrom: view.viewport.from,
          };
        })()`,
      },
    );

    if (exceptionDetails) throw new Error(JSON.stringify(exceptionDetails));
    expect(result.value.viewportFrom).toBeGreaterThan(0);
    expect(result.value.parentsMeasured).toEqual([false, false]);
    expect(result.value.before).toHaveLength(2);
    expect(result.value.after).toEqual(result.value.before);
  } finally {
    native.close();
    await resetSettings();
    await applyState("|");
  }
}, 20000);

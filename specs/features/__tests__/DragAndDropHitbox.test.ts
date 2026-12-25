import { writeFile } from "node:fs/promises";

import NativeInput from "../../../tests/jest/native-input";

describe("Visible bullet drag targets (#691), real Obsidian", () => {
  const native = new NativeInput();
  let originalFoldIndent: boolean;
  const initial = [
    "- sacascas",
    "    - line 2",
    "        - vsdvsdsdv",
    "        - scascas",
    "- Drop target",
    "",
    "|",
  ];

  beforeEach(async () => {
    await resetSettings();
    await setSetting({ k: "dnd", v: true });
    await getListGuideSnapshot({ source: false });
    await applyState(initial);
    await getNativeListTarget({ line: 1, kind: "bullet" });
    await nativeInput({ action: "editorSetup" });
    // Actually click outside the parent: the bug depends on its inactive row.
    const connection = await native.find("main");
    const point = await connection.evaluate(`(() => {
      const view = app.workspace.activeEditor.editor.cm;
      const rect = view.coordsAtPos(view.state.doc.length);
      return { x: rect.left + 2, y: (rect.top + rect.bottom) / 2 };
    })()`);
    await nativeInput({ action: "move", ...point });
    await nativeInput({ action: "down", ...point });
    await nativeInput({ action: "up", ...point });
    expect((await getCurrentState()).selections[0].head.line).toBe(6);
    originalFoldIndent = await connection.evaluate(
      'app.vault.getConfig("foldIndent")',
    );
    expect(originalFoldIndent).toBe(true);
  });

  afterEach(async () => {
    try {
      await simulateKeydown("Escape");
      const connection = await native.find("main");
      await connection.evaluate(`(() => {
        app.vault.setConfig("foldIndent", ${originalFoldIndent});
        app.workspace.updateOptions();
      })()`);
      await nativeInput({ action: "editorRestore" });
      await nativeInput({ action: "reset" });
    } finally {
      native.close();
      await resetSettings();
      await getListGuideSnapshot({ source: false });
    }
  });

  async function evidence(stage: string, details: unknown) {
    const rendered = await nativeInput({ action: "editorSnapshot" });
    const state = await getCurrentState();
    const drag = await getDragAndDropSnapshot();
    const data = { details, rendered, state, drag };
    console.log("#691", stage, JSON.stringify(data));
    if (process.env.OUTLINER_TEST_ARTIFACTS) {
      const connection = await native.find("main");
      const { data: image } = await connection.send("Page.captureScreenshot");
      await writeFile(
        `${process.env.OUTLINER_TEST_ARTIFACTS}/${stage}.json`,
        JSON.stringify(data, null, 2),
      );
      await writeFile(
        `${process.env.OUTLINER_TEST_ARTIFACTS}/${stage}.png`,
        Buffer.from(image, "base64"),
      );
    }
    return data;
  }

  test.each([
    { name: "inactive-parent", line: 1 },
    { name: "leaf-control", line: 2 },
    { name: "source-parent", line: 1, source: true },
    { name: "active-parent", line: 1, active: true },
    { name: "fold-indent-off", line: 1, foldIndent: false },
    { name: "list-styling-off", line: 1, styleLists: false },
  ])("$name bullet drag moves the whole item", async (testCase) => {
    if (testCase.source) await getListGuideSnapshot({ source: true });
    if (testCase.foldIndent === false) {
      const connection = await native.find("main");
      await connection.evaluate(`(() => {
        app.vault.setConfig("foldIndent", false);
        app.workspace.updateOptions();
      })()`);
    }
    if (testCase.styleLists === false) {
      await setSetting({ k: "styleLists", v: false });
    }
    if (testCase.active) {
      const connection = await native.find("main");
      const point = await connection.evaluate(`(() => {
        const view = app.workspace.activeEditor.editor.cm;
        const rect = view.coordsAtPos(view.state.doc.line(2).to);
        return { x: rect.left - 2, y: (rect.top + rect.bottom) / 2 };
      })()`);
      await nativeInput({ action: "move", ...point });
      await nativeInput({ action: "down", ...point });
      await nativeInput({ action: "up", ...point });
      expect((await getCurrentState()).selections[0].head.line).toBe(1);
    }
    const target = await getNativeListTarget({
      line: testCase.line,
      kind: "bullet",
    });
    const top = await getNativeListTarget({ line: 0, kind: "bullet" });
    const destination = { x: top.point.x, y: top.point.y - 15 };
    await nativeInput({ action: "move", ...target.point });
    const before = await evidence(`${testCase.name}-before`, target);
    expect(before.rendered.livePreview).toBe(!testCase.source);
    await nativeInput({ action: "down", ...target.point });
    await nativeInput({ action: "move", ...destination });
    const during = await evidence(`${testCase.name}-during`, target);
    await nativeInput({ action: "up", ...destination });
    const after = await evidence(`${testCase.name}-after`, target);
    expect(after.state.value).toBe(
      testCase.line === 2
        ? "- vsdvsdsdv\n- sacascas\n    - line 2\n        - scascas\n- Drop target\n\n"
        : "- line 2\n    - vsdvsdsdv\n    - scascas\n- sacascas\n- Drop target\n\n",
    );
    expect(during.drag.active).toBe(true);
    expect(during.drag.documents[0]).toMatchObject({
      visibleDropZones: 1,
      draggingLines: testCase.line === 2 ? 1 : 3,
    });
    expect(target.matches).toBe(true);
  });

  test("disabling DnD restores native fold geometry and fold clicks", async () => {
    const connection = await native.find("main");
    const geometry = () =>
      connection.evaluate(`(() => {
        const view = app.workspace.activeEditor.editor.cm;
        const node = view.domAtPos(view.state.doc.line(2).from).node;
        const row = (node.nodeType === 1 ? node : node.parentElement).closest(".cm-line");
        const fold = row.querySelector(".cm-fold-indicator .collapse-indicator");
        const style = getComputedStyle(fold);
        return { rect: fold.getBoundingClientRect().toJSON(),
          padding: style.paddingInlineEnd, inset: style.insetInlineEnd };
      })()`);
    await setSetting({ k: "dnd", v: false });
    const baseline = await geometry();
    await setSetting({ k: "dnd", v: true });
    expect(await geometry()).toMatchObject({ padding: "0px", inset: "0px" });
    await setSetting({ k: "dnd", v: false });
    expect(await geometry()).toEqual(baseline);
    for (const folds of [[1], []]) {
      const target = await getNativeListTarget({ line: 1, kind: "fold" });
      expect(target.matches).toBe(true);
      await nativeInput({ action: "move", ...target.point });
      await nativeInput({ action: "down", ...target.point });
      await nativeInput({ action: "up", ...target.point });
      expect((await getCurrentState()).folds).toEqual(folds);
      expect(await getDragAndDropSnapshot()).toMatchObject({
        pending: false,
        active: false,
      });
    }
    expect((await getCurrentState()).value).toBe(
      initial.join("\n").replace("|", ""),
    );
  });
});

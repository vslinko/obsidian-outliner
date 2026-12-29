describe("Enter below a childless space-indented root, real Zoom 1.1.2", () => {
  beforeAll(async () => {
    await resetSettings();
    await applyState("- parent\n  - zoomed|");
    await nativeInput({ action: "editorSetup", useTab: true });
    await nativeInput({ action: "zoomSetup" });
  }, 20000);

  afterAll(async () => {
    // Run every cleanup even when enabling the companion or an assertion fails.
    const errors: unknown[] = [];
    for (const cleanup of [
      () => nativeInput({ action: "zoomRestore" }),
      () => nativeInput({ action: "editorRestore" }),
      () => applyState("|"),
      () => resetSettings(),
      () => nativeInput({ action: "reset" }),
    ]) {
      try {
        await cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new Error(errors.map(String).join("; "));
  }, 20000);

  async function expectVisible(lastLine: number, lastCh: number) {
    // Direct DOM observation: a mode-changing helper would reset real Zoom.
    const snapshot = await nativeInput({ action: "zoomSnapshot" });
    expect(snapshot).toMatchObject({
      id: "obsidian-zoom",
      version: "1.1.2",
      sameInstance: true,
      useTab: true,
      tabSize: 4,
      vimMode: false,
      focused: true,
      livePreview: true,
      cursorRendered: true,
      range: { from: { line: 1, ch: 0 }, to: { line: lastLine, ch: lastCh } },
      cursor: { line: lastLine, ch: lastCh },
    });
    // Breadcrumbs may contain parent; inspect only .cm-content, not the header.
    expect(snapshot.renderedText).not.toContain("parent");
    expect(snapshot.renderedText).toContain("zoomed");
    for (let line = 1; line <= lastLine; line++) {
      const rendered = snapshot.renderedLines.find(
        (item) => item.line === line,
      );
      expect(rendered).toBeDefined();
      expect(rendered).toMatchObject({ inViewport: true, bullets: 1 });
      expect(rendered.height).toBeGreaterThan(0);
      expect(rendered.width).toBeGreaterThan(0);
    }
    return snapshot;
  }

  test("native Enter, typing and another Enter keep six-space children visible and zoomed", async () => {
    await expect(await getCurrentState()).toEqualEditorState(
      "- parent\n  - zoomed|",
    );
    await executeCommandById("obsidian-zoom:zoom-in");
    await expectVisible(1, 10);

    await nativeInput({ action: "enter" });
    await expect(await getCurrentState()).toEqualEditorState(
      "- parent\n  - zoomed\n      - |",
    );
    await expectVisible(2, 8);

    await nativeInput({ action: "insertText", text: "child" });
    await expect(await getCurrentState()).toEqualEditorState(
      "- parent\n  - zoomed\n      - child|",
    );
    expect((await expectVisible(2, 13)).renderedText).toContain("child");

    await nativeInput({ action: "enter" });
    await expect(await getCurrentState()).toEqualEditorState(
      "- parent\n  - zoomed\n      - child\n      - |",
    );
    expect((await expectVisible(3, 8)).renderedText).toContain("child");
  }, 20000);
});

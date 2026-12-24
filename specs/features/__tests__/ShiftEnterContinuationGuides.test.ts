describe("Native two-space continuation guides (#665), real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    // Reuse the existing CDP editor fixture, with spaces and tab size 4.
    await applyState("- parent|\n  - child");
    await getNativeListTarget({ line: 0, kind: "fold" });
    await nativeInput({ action: "editorSetup" });
  });

  afterEach(async () => {
    try {
      await nativeInput({ action: "editorRestore" });
    } finally {
      await nativeInput({ action: "reset" });
      await resetSettings();
      await getListGuideSnapshot({ source: false });
    }
  });

  const nativeGuides = (snapshot: ListGuideSnapshot) =>
    snapshot.lines
      .flatMap((line) => line.nativeGuides)
      .filter(
        (guide) =>
          !["none", "normal"].includes(guide.content) &&
          guide.borderColor !== "rgba(0, 0, 0, 0)" &&
          guide.borderStyle === "solid" &&
          parseFloat(guide.borderWidth) > 0 &&
          parseFloat(guide.width) > 0 &&
          parseFloat(guide.height) > 0,
      );

  test.each([false, true])(
    "Shift+Enter needs no extra spaces for an Outliner guide (source=%s)",
    async (source) => {
      // Positive control: native guides are actually enabled and measurable.
      await setSetting({ k: "listLines", v: false });
      await applyState("- Paragraph 1\n    Paragraph 2|");
      const four = await getListGuideSnapshot({ source });
      expect(four.livePreview).toBe(!source);
      expect(four.enabled).toBe(false);
      expect(nativeGuides(four)).toHaveLength(1);
      expect(four.outlinerGuides).toHaveLength(0);

      // Capture real Chromium keyboard input, not a pre-indented fixture.
      await applyState("- Paragraph 1|");
      await selectTestEditor({ window: "main", focus: true });
      expect(await nativeInput({ action: "editorSnapshot" })).toMatchObject({
        focused: true,
        livePreview: !source,
        vimMode: false,
        useTab: false,
        tabSize: 4,
      });
      await nativeInput({ action: "shiftEnter" });
      await expect(await getCurrentState()).toEqualEditorState(
        "- Paragraph 1\n  |",
      );
      await nativeInput({ action: "insertText", text: "Paragraph 2" });
      const state = "- Paragraph 1\n  Paragraph 2|";
      await expect(await getCurrentState()).toEqualEditorState(state);
      expect(
        (await nativeInput({ action: "editorSnapshot" })).renderedText,
      ).toContain("Paragraph 2");

      const off = await getListGuideSnapshot({ source });
      expect(nativeGuides(off)).toHaveLength(0);
      expect(off.outlinerGuides).toHaveLength(0);

      await setSetting({ k: "listLines", v: true });
      const on = await getListGuideSnapshot({ source });
      expect(on.enabled).toBe(true);
      expect(on.lines.map((line) => line.text)).toEqual([
        "- Paragraph 1",
        "  Paragraph 2",
      ]);
      expect(nativeGuides(on)).toHaveLength(0);
      expect(on.outlinerGuides).toHaveLength(1);
      const guide = on.outlinerGuides[0];
      const continuation = on.lines[1].rect;
      expect(guide.backgroundImage).not.toBe("none");
      expect(guide.x).toBeGreaterThanOrEqual(continuation.x);
      expect(guide.x + guide.width).toBeLessThan(
        continuation.x + continuation.width,
      );
      expect(guide.y).toBeLessThan(continuation.y + continuation.height);
      expect(guide.y + guide.height).toBeGreaterThan(continuation.y);
      await expect(await getCurrentState()).toEqualEditorState(state);
    },
    20000,
  );
});

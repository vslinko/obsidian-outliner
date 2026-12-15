describe("Undo Enter on a folded parent (#493), real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    // Register the main CDP document, then disable Vim for native key input.
    await applyState("- a|\n    - aa");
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

  test.each([
    [false, "    ", true],
    [true, "    ", true],
    [false, "\t", true],
    [true, "\t", true],
    [false, "    ", false],
    [true, "    ", false],
  ] as const)(
    "source=%s, indent=%j, Enhance Enter=%s: undo keeps the child hidden",
    async (source, indent, enhance) => {
      await setSetting({ k: "betterEnter", v: enhance });
      await getListGuideSnapshot({ source });
      const initial = `- a|\n${indent}- aa`;
      await applyState(initial);
      await selectTestEditor({ window: "main", focus: true });

      const snapshot = async (stage: string) => {
        // Allow CodeMirror to render before reading the actual DOM.
        await new Promise((resolve) => setTimeout(resolve, 100));
        const rendered = await nativeInput({ action: "editorSnapshot" });
        console.log("#493", { source, indent, enhance, stage, rendered });
        expect(rendered).toMatchObject({
          focused: true,
          livePreview: !source,
          vimMode: false,
        });
        return rendered.renderedText;
      };
      // Positive control: this observer sees the child in the expanded DOM.
      expect(await snapshot("expanded")).toContain("aa");
      const fold = async () => {
        const target = await getNativeListTarget({ line: 0, kind: "fold" });
        await nativeInput({ action: "move", ...target.point });
        const hit = await getNativeListTarget({ line: 0, kind: "fold" });
        expect(hit.matches).toBe(true);
        await nativeInput({ action: "down", ...hit.point });
        await nativeInput({ action: "up", ...hit.point });
      };
      await fold();
      expect((await getCurrentState()).folds).toEqual([0]);
      expect(await snapshot("folded")).not.toContain("aa");

      await nativeInput({ action: "enter" });
      expect((await getCurrentState()).value).toBe(
        initial.replace("|", "") + "\n- ",
      );
      expect(await snapshot("after-enter")).not.toContain("aa");
      await nativeInput({ action: "undo" });
      const afterUndo = await snapshot("after-undo");
      // Text and fold markers alone passed even while the child leaked inline.
      await expect(await getCurrentState()).toEqualEditorState(
        initial.replace("|", "| #folded"),
      );
      await fold();
      expect(await snapshot("reexpanded")).toContain("aa");
      await expect(await getCurrentState()).toEqualEditorState(initial);
      expect(afterUndo).not.toContain("aa");
    },
    15000,
  );
});

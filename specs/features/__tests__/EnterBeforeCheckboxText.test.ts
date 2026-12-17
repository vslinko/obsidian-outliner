describe("Enter before checkbox text (#505), real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    // A parent supplies the fold target used by the existing CDP fixture.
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

  describe.each([false, true])("source=%s", (source) => {
    test("disabled Enhance Enter leaves native Obsidian behavior unchanged", async () => {
      await setSetting({ k: "betterEnter", v: false });
      await getListGuideSnapshot({ source });
      await applyState("- [X] |Existing task");
      await selectTestEditor({ window: "main", focus: true });
      await nativeInput({ action: "enter" });
      await expect(await getCurrentState()).toEqualEditorState(
        "- [X] \n- [ ] |Existing task",
      );
    });

    test.each(["X", "x", " "])(
      "Enter inserts an unchecked task above [%s] and keeps the caret in it",
      async (status) => {
        await setSetting({ k: "betterEnter", v: true });
        await getListGuideSnapshot({ source });
        await applyState(`- [${status}] |Existing task`);
        await selectTestEditor({ window: "main", focus: true });

        const snapshot = async (stage: string) => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          const rendered = await nativeInput({ action: "editorSnapshot" });
          const state = await getCurrentState();
          console.log("#505", { source, status, stage, rendered, state });
          expect(rendered).toMatchObject({
            focused: true,
            livePreview: !source,
            vimMode: false,
          });
          expect(rendered.renderedText).toContain("Existing task");
          return state;
        };
        // Positive control: the editor is focused, in the intended mode, and
        // actually rendering the task before a native Chromium keypress.
        await expect(await snapshot("before")).toEqualEditorState(
          `- [${status}] |Existing task`,
        );
        await nativeInput({ action: "enter" });
        const after = await snapshot("after");
        await expect(after).toEqualEditorState(
          `- [ ] |\n- [${status}] Existing task`,
        );
        // Verify the visible insertion target, not only model coordinates.
        await nativeInput({ action: "insertText", text: "New task" });
        await expect(await getCurrentState()).toEqualEditorState(
          `- [ ] New task|\n- [${status}] Existing task`,
        );
      },
    );
  });
});

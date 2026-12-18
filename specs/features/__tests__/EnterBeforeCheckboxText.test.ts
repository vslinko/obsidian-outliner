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

    test.each([
      {
        name: "a continuation note keeps the original checked state",
        before: "- [X] \n  no|te",
        after: "- [X] \n  no\n- [ ] |te",
      },
      {
        name: "extra spaces keep the task and the offset cursor below",
        before: "- [X]  |Existing task",
        after: "- [ ] \n- [X]  |Existing task",
      },
      {
        name: "one text character before the cursor keeps normal splitting",
        before: "- [X] E|xisting task",
        after: "- [X] E\n- [ ] |xisting task",
      },
    ])("$name", async ({ before, after }) => {
      await getListGuideSnapshot({ source });
      await applyState(before);
      await selectTestEditor({ window: "main", focus: true });
      await nativeInput({ action: "enter" });
      await expect(await getCurrentState()).toEqualEditorState(after);
      await nativeInput({ action: "insertText", text: "New " });
      await expect(await getCurrentState()).toEqualEditorState(
        after.replace("|", "New |"),
      );
    });

    test("Enter keeps the original task folded with its child hidden", async () => {
      await getListGuideSnapshot({ source });
      await applyState("- [X] |Existing task #folded\n  - Child");
      await selectTestEditor({ window: "main", focus: true });
      expect(
        (await nativeInput({ action: "editorSnapshot" })).renderedText,
      ).not.toContain("Child");
      await nativeInput({ action: "enter" });
      await expect(await getCurrentState()).toEqualEditorState(
        "- [ ] |\n- [X] Existing task #folded\n  - Child",
      );
      expect(
        (await nativeInput({ action: "editorSnapshot" })).renderedText,
      ).not.toContain("Child");
    });

    test.each(["X", "x", " "])(
      "Enter inserts an unchecked task above [%s] and keeps the caret in it",
      async (status) => {
        await setSetting({ k: "betterEnter", v: true });
        await getListGuideSnapshot({ source });
        await applyState(`- [${status}] |Existing task`);
        await selectTestEditor({ window: "main", focus: true });

        const snapshot = async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          const rendered = await nativeInput({ action: "editorSnapshot" });
          const state = await getCurrentState();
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
        await expect(await snapshot()).toEqualEditorState(
          `- [${status}] |Existing task`,
        );
        await nativeInput({ action: "enter" });
        const after = await snapshot();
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

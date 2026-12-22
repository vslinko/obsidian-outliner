describe("test bridge browser input, real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    await selectTestEditor({ window: "main" });
    await nativeInput({ action: "editorSetup" });
    expect((await nativeInput({ action: "editorSnapshot" })).vimMode).toBe(
      false,
    );
  });

  afterEach(async () => {
    try {
      await closePopoutEditor();
      await selectTestEditor({ window: "main" });
    } finally {
      try {
        await nativeInput({ action: "editorRestore" });
      } finally {
        await nativeInput({ action: "reset" });
        await resetSettings();
      }
    }
  });

  test("insertText replaces a selection with Unicode and can be undone", async () => {
    await applyState("Before |old| after");
    await insertText("日本語 😀");
    expect(await getCurrentState()).toEqual(
      await parseState("Before 日本語 😀| after"),
    );
    await nativeInput({ action: "undo" });
    expect((await getCurrentState()).value).toBe("Before old after");
  });

  test("insertText runs the editor's wikilink auto-pairing input handler", async () => {
    await applyState("- |");
    await insertText("[");
    await insertText("[");
    expect(await getCurrentState()).toEqual(await parseState("- [[|]]"));
  });

  test("typing after Enter continues an unchecked checkbox", async () => {
    await applyState("- [x] Done|");
    await simulateKeydown("Enter");
    await insertText("Next task");
    expect(await getCurrentState()).toEqual(
      await parseState(["- [x] Done", "- [ ] Next task|"]),
    );
  });

  test("insertText targets the selected pop-out, not the previously focused main editor", async () => {
    await applyState("Main|");
    expect(await openPopoutEditor()).toBe(true);
    await applyState("Popout |old|");
    await selectTestEditor({ window: "main" });
    await selectTestEditor({ window: "popout", focus: false });
    await insertText("😀");
    expect(await getCurrentState()).toEqual(await parseState("Popout 😀|"));
    await selectTestEditor({ window: "main" });
    expect(await getCurrentState()).toEqual(await parseState("Main|"));
    await insertText(" updated");
    expect(await getCurrentState()).toEqual(await parseState("Main updated|"));
    await selectTestEditor({ window: "popout" });
    expect(await getCurrentState()).toEqual(await parseState("Popout 😀|"));
  });

  test("Escape and Vim O use DOM input before typing into the new sibling", async () => {
    await nativeInput({ action: "editorRestore" });
    expect((await nativeInput({ action: "editorSnapshot" })).vimMode).toBe(
      true,
    );
    await applyState(["- one", "- two|", "  - child"]);
    await simulateKeydown("Escape");
    await simulateKeydown("Shift-KeyO");
    await insertText("new sibling");
    expect(await getCurrentState()).toEqual(
      await parseState(["- one", "- new sibling|", "- two", "  - child"]),
    );
  });
});

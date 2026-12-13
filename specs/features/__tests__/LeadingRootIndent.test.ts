describe.each([1, 2, 3])("root indent: %i spaces (#591)", (width) => {
  const indent = " ".repeat(width);
  const childIndent = indent + "    ";

  beforeEach(async () => {
    await resetSettings();
  });

  test("movement commands preserve a checklist subtree and cursor after reparsing", async () => {
    const before = [
      "### My List",
      `${indent}- [ ] First`,
      `${indent}- [ ] Mo|ved`,
      `${childIndent}- [ ] Child`,
      `${indent}- [ ] Last`,
    ];
    await applyState(before);

    await executeCommandById("obsidian-outliner:move-list-item-down");
    await expect(await getCurrentState()).toEqualEditorState([
      "### My List",
      `${indent}- [ ] First`,
      `${indent}- [ ] Last`,
      `${indent}- [ ] Mo|ved`,
      `${childIndent}- [ ] Child`,
    ]);

    await executeCommandById("obsidian-outliner:move-list-item-up");
    await expect(await getCurrentState()).toEqualEditorState(before);
  });

  test("movement commands preserve a child crossing parents in both directions", async () => {
    const before = [
      `${indent}- Source`,
      `${childIndent}- Mo|ved`,
      `${indent}- Destination`,
    ];
    await applyState(before);

    await executeCommandById("obsidian-outliner:move-list-item-down");
    await expect(await getCurrentState()).toEqualEditorState([
      `${indent}- Source`,
      `${indent}- Destination`,
      `${childIndent}- Mo|ved`,
    ]);

    await executeCommandById("obsidian-outliner:move-list-item-up");
    await expect(await getCurrentState()).toEqualEditorState(before);
  });

  test("Tab uses the configured two-space step and Shift-Tab preserves the root indent", async () => {
    // The isolated vault sets useTab=false and tabSize=2 in global setup.
    const before = [`${indent}- First`, `${indent}- Mo|ved`];
    await applyState(before);

    await simulateKeydown("Tab");
    await expect(await getCurrentState()).toEqualEditorState([
      `${indent}- First`,
      `${indent}  - Mo|ved`,
    ]);

    await simulateKeydown("Shift-Tab");
    await expect(await getCurrentState()).toEqualEditorState(before);

    await simulateKeydown("Shift-Tab");
    await expect(await getCurrentState()).toEqualEditorState(before);
  });

  test("Tab derives a relative step from children rather than the root whitespace", async () => {
    const before = [
      `${indent}- First`,
      `${indent}- Mo|ved`,
      `${childIndent}- Child`,
    ];
    await applyState(before);

    await simulateKeydown("Tab");
    await expect(await getCurrentState()).toEqualEditorState([
      `${indent}- First`,
      `${childIndent}- Mo|ved`,
      `${childIndent}    - Child`,
    ]);

    await simulateKeydown("Shift-Tab");
    await expect(await getCurrentState()).toEqualEditorState(before);
  });

  test("Enter creates checklist children and keeps their indent on the next action", async () => {
    await applyState([
      `${indent}- [ ] Parent|`,
      `${childIndent}- [ ] Existing child`,
    ]);

    await simulateKeydown("Enter");
    await expect(await getCurrentState()).toEqualEditorState([
      `${indent}- [ ] Parent`,
      `${childIndent}- [ ] |`,
      `${childIndent}- [ ] Existing child`,
    ]);

    await insertText("New child");
    await simulateKeydown("Enter");
    await expect(await getCurrentState()).toEqualEditorState([
      `${indent}- [ ] Parent`,
      `${childIndent}- [ ] New child`,
      `${childIndent}- [ ] |`,
      `${childIndent}- [ ] Existing child`,
    ]);
  });
});

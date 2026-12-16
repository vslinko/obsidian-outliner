describe("Enter on image embeds (#605), real Obsidian", () => {
  let originalLivePreview: boolean | undefined;

  const snapshot = () => nativeInput({ action: "editorSnapshot" });

  beforeEach(async () => {
    originalLivePreview = undefined;
    await resetSettings();
    await setSetting({ k: "betterEnter", v: true });
    await testImageEmbed({ action: "create" });
    await nativeInput({ action: "editorSetup" });
    originalLivePreview = (await snapshot()).livePreview;
    if (!originalLivePreview) {
      await executeCommandById("editor:toggle-source");
    }
    expect(await snapshot()).toMatchObject({
      livePreview: true,
      vimMode: false,
    });
  });

  afterEach(async () => {
    try {
      if (
        originalLivePreview !== undefined &&
        (await snapshot()).livePreview !== originalLivePreview
      ) {
        await executeCommandById("editor:toggle-source");
      }
    } finally {
      try {
        await nativeInput({ action: "editorRestore" });
      } finally {
        await nativeInput({ action: "reset" });
        await testImageEmbed({ action: "cleanup" });
        await resetSettings();
      }
    }
  });

  async function renderImageEmbed(state: string) {
    await applyState(state);
    await selectTestEditor({ window: "main" });
    const target = await testImageEmbed({ action: "target" });
    expect(target.selected).toBe(false);
    expect(target.modImageSelected).toBe(false);
    expect(target.embedSelected).toBe(false);
    if (!target.point) {
      throw new Error("Missing image embed coordinates");
    }
    return target.point;
  }

  test.each([
    ["wikilink image embed", "- ![[fixture.png]]|", "- ![[|fixture.png|]]"],
    ["markdown image embed", "- ![](fixture.png)|", "- ![](|fixture.png|)"],
  ])(
    "Enter on a clicked %s reveals the embed markup without splitting the list",
    async (_, initial, expected) => {
      const point = await renderImageEmbed(initial);

      await nativeInput({ action: "move", ...point });
      await nativeInput({ action: "down", ...point });
      await nativeInput({ action: "up", ...point });

      const selectedState = await testImageEmbed({ action: "snapshot" });
      expect(selectedState.selected).toBe(true);
      expect(selectedState.modImageSelected).toBe(true);
      expect(selectedState.embedSelected).toBe(true);

      await nativeInput({ action: "enter" });

      const afterEnter = await testImageEmbed({ action: "snapshot" });
      expect(afterEnter.revealTooltip).toBe(true);
      await expect(await getCurrentState()).toEqualEditorState(expected);
    },
  );

  test("Enter next to an unselected image embed creates a sibling list item", async () => {
    await renderImageEmbed("- ![[fixture.png]]|");

    await nativeInput({ action: "enter" });

    await expect(await getCurrentState()).toEqualEditorState([
      "- ![[fixture.png]]",
      "- |",
    ]);
  });

  test("Enter before an unselected image embed splits the list item normally", async () => {
    await renderImageEmbed("- |![[fixture.png]]");

    await nativeInput({ action: "enter" });

    await expect(await getCurrentState()).toEqualEditorState([
      "- ",
      "- |![[fixture.png]]",
    ]);
  });
});

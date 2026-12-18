describe("Enter on image embeds (#605), real Obsidian", () => {
  const imageName = "outliner-test-image-embed.png";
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
        try {
          await nativeInput({ action: "reset" });
        } finally {
          try {
            await testImageEmbed({ action: "cleanup" });
          } finally {
            await resetSettings();
          }
        }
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

  async function clickImage(point: NativePoint) {
    await nativeInput({ action: "move", ...point });
    await nativeInput({ action: "down", ...point });
    await nativeInput({ action: "up", ...point });
  }

  async function revealSelectedImage(expected: string) {
    expect(await testImageEmbed({ action: "snapshot" })).toMatchObject({
      selected: true,
      modImageSelected: true,
      embedSelected: true,
    });
    await nativeInput({ action: "enter" });
    expect((await testImageEmbed({ action: "snapshot" })).revealTooltip).toBe(
      true,
    );
    await expect(await getCurrentState()).toEqualEditorState(expected);
  }

  test.each([
    ["wikilink image embed", `- ![[${imageName}]]|`, `- ![[|${imageName}|]]`],
    ["markdown image embed", `- ![](${imageName})|`, `- ![](|${imageName}|)`],
  ])(
    "Enter on a clicked %s reveals the embed markup without splitting the list",
    async (_, initial, expected) => {
      await clickImage(await renderImageEmbed(initial));
      await revealSelectedImage(expected);
    },
  );

  test.each([
    {
      action: "arrowLeft" as const,
      initial: `- ![[${imageName}]]|`,
      expected: `- ![[|${imageName}|]]`,
    },
    {
      action: "arrowRight" as const,
      initial: `- |![[${imageName}]]`,
      expected: `- ![[|${imageName}|]]`,
    },
    {
      action: "arrowLeft" as const,
      initial: `- ![](${imageName})|`,
      expected: `- ![](|${imageName}|)`,
    },
    {
      action: "arrowRight" as const,
      initial: `- |![](${imageName})`,
      expected: `- ![](|${imageName}|)`,
    },
  ])(
    "$action selects the image from $initial; Enter reveals it without splitting the list",
    async ({ action, initial, expected }) => {
      await renderImageEmbed(initial);
      await nativeInput({ action });
      await revealSelectedImage(expected);
    },
  );

  test("Enter next to an unselected image embed creates a sibling list item", async () => {
    await renderImageEmbed(`- ![[${imageName}]]|`);

    await nativeInput({ action: "enter" });

    await expect(await getCurrentState()).toEqualEditorState([
      `- ![[${imageName}]]`,
      "- |",
    ]);
  });

  test("Enter at item start keeps typing above an unselected image embed", async () => {
    await renderImageEmbed(`- |![[${imageName}]]`);

    await nativeInput({ action: "enter" });

    await expect(await getCurrentState()).toEqualEditorState([
      "- |",
      `- ![[${imageName}]]`,
    ]);
    await nativeInput({ action: "insertText", text: "New item" });
    await expect(await getCurrentState()).toEqualEditorState([
      "- New item|",
      `- ![[${imageName}]]`,
    ]);
  });

  test("Enter returns to normal after ArrowRight clears image selection", async () => {
    await clickImage(await renderImageEmbed(`- ![[${imageName}]]|`));
    expect((await testImageEmbed({ action: "snapshot" })).selected).toBe(true);

    await nativeInput({ action: "arrowRight" });
    expect(await testImageEmbed({ action: "snapshot" })).toMatchObject({
      selected: false,
      modImageSelected: false,
      embedSelected: false,
    });
    await nativeInput({ action: "enter" });

    await expect(await getCurrentState()).toEqualEditorState([
      `- ![[${imageName}]]`,
      "- |",
    ]);
  });
});

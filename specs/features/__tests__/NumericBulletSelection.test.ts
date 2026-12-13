describe.each([
  ["Live Preview", true],
  ["Source", false],
] as const)(
  "Numeric bullet selections (#654), %s native input",
  (_, livePreview) => {
    const parents = Array.from(
      { length: 9 },
      (_, i) => `${i + 1}. item ${i + 1}`,
    );
    let originalLivePreview: boolean | undefined;

    const snapshot = () => nativeInput({ action: "editorSnapshot" });

    beforeEach(async () => {
      originalLivePreview = undefined;
      await resetSettings();
      await setSetting({ k: "betterTab", v: true });
      await applyState(["- |fixture"]);
      // Reuse the existing document tag for CDP discovery, but remove the drag
      // widget before testing ordinary numeric markers and editor focus.
      await testHandle({ action: "install", line: 0 });
      await testHandle({ action: "clear" });
      await nativeInput({ action: "editorSetup" });
      originalLivePreview = (await snapshot()).livePreview;
      if (originalLivePreview !== livePreview) {
        await executeCommandById("editor:toggle-source");
      }
      // Native Tab with the harness's Vim=true follows Vim's separate key path.
      // Assert the non-Vim, four-space fixture instead of mistaking that for a
      // product regression or relying on the harness's two-space defaults.
      expect(await snapshot()).toMatchObject({
        livePreview,
        vimMode: false,
        useTab: false,
        tabSize: 4,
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
          await testHandle({ action: "clear" });
          await resetSettings();
        }
      }
    });

    async function check(
      action: "tab" | "shiftTab",
      before: string[],
      after: string[],
    ) {
      await applyState(before);
      await selectTestEditor({ window: "main" });
      await expect(await getCurrentState()).toEqualEditorState(before);
      expect((await snapshot()).focused).toBe(true);

      await nativeInput({ action });
      // No focus() or synthetic bridge keydown between the trusted Tab and
      // typing: an escaped cursor/focus must fail rather than be repaired here.
      expect((await snapshot()).focused).toBe(true);
      await expect(await getCurrentState()).toEqualEditorState(after);
      await nativeInput({ action: "insertText", text: "X" });
      expect((await snapshot()).focused).toBe(true);
      await expect(await getCurrentState()).toEqualEditorState(
        after.map((line) => line.replace("|", "X|")),
      );
    }

    test.each([
      ["end", "10. item 10|", "    1. item 10|"],
      ["middle", "10. it|em 10", "    1. it|em 10"],
    ])("Tab on item 10 preserves the text %s", async (_, before, after) => {
      await check("tab", [...parents, before], [...parents, after]);
    });

    test("Shift-Tab grows child marker 1 to sibling 10", async () => {
      await check(
        "shiftTab",
        [...parents, "    1. nested|"],
        [...parents, "10. nested|"],
      );
    });

    test.each([
      ["right boundary", "100.| abcdef", "    1.| abcdef"],
      ["inner position retained", "1|00. abcdef", "    1|. abcdef"],
      ["inner position at new boundary", "10|0. abcdef", "    1.| abcdef"],
      ["inner position clamped", "100|. abcdef", "    1.| abcdef"],
    ])("Tab maps shortened marker: %s", async (_, before, after) => {
      await setSetting({ k: "stickCursor", v: "never" });
      // Obsidian can normalize a pasted "1. prev / 100. item" fixture before
      // the key under test, so keep the initial numbering canonical.
      const preceding = Array.from(
        { length: 99 },
        (_, i) => `${i + 1}. item ${i + 1}`,
      );
      await check("tab", [...preceding, before], [...preceding, after]);
    });
  },
);

import NativeInput from "../../../tests/jest/native-input";

const modes = ["start-from-1", "keep-first-number", "disabled"] as const;

describe.each([true, false])(
  "Ordered list renumbering, Live Preview=%s",
  (livePreview) => {
    const browser = new NativeInput();
    let originalLivePreview: boolean | undefined;
    let originalSmartLists: boolean | undefined;

    async function smartLists(enabled: boolean) {
      const connection = await browser.find("main");
      await connection.evaluate(`(() => {
      const app = window.ObsidianOutlinerPlugin.app;
      app.vault.setConfig("smartIndentList", ${enabled});
      app.workspace.updateOptions();
    })()`);
      expect(
        await connection.evaluate(
          "window.ObsidianOutlinerPlugin.app.vault.getConfig('smartIndentList')",
        ),
      ).toBe(enabled);
    }

    beforeEach(async () => {
      originalLivePreview = undefined;
      originalSmartLists = undefined;
      await resetSettings();
      await applyState("- |fixture");
      await testHandle({ action: "install", line: 0 });
      await testHandle({ action: "clear" });
      await nativeInput({ action: "editorSetup" });
      originalLivePreview = (await nativeInput({ action: "editorSnapshot" }))
        .livePreview;
      const connection = await browser.find("main");
      originalSmartLists = await connection.evaluate(
        "window.ObsidianOutlinerPlugin.app.vault.getConfig('smartIndentList')",
      );
      await smartLists(false);
      if (originalLivePreview !== livePreview)
        await executeCommandById("editor:toggle-source");
      expect(await nativeInput({ action: "editorSnapshot" })).toMatchObject({
        livePreview,
        vimMode: false,
        tabSize: 4,
      });
    });

    afterEach(async () => {
      try {
        const connection = await browser.find("main");
        await connection.evaluate(`(() => {
        const app = window.ObsidianOutlinerPlugin.app;
        app.vault.setConfig("smartIndentList", ${JSON.stringify(originalSmartLists)});
        app.workspace.updateOptions();
      })()`);
        if (
          originalLivePreview !== undefined &&
          (await nativeInput({ action: "editorSnapshot" })).livePreview !==
            originalLivePreview
        ) {
          await executeCommandById("editor:toggle-source");
        }
      } finally {
        try {
          await nativeInput({ action: "editorRestore" });
        } finally {
          browser.close();
          await nativeInput({ action: "reset" });
          await testHandle({ action: "clear" });
          await resetSettings();
        }
      }
    });

    async function ready(mode: (typeof modes)[number], state: string) {
      await setSetting({ k: "orderedListRenumbering", v: mode });
      await applyState(state);
      await selectTestEditor({ window: "main", focus: true });
      await expect(await getCurrentState()).toEqualEditorState(state);
      expect((await nativeInput({ action: "editorSnapshot" })).focused).toBe(
        true,
      );
    }

    async function assertThenType(expected: string) {
      await expect(await getCurrentState()).toEqualEditorState(expected);
      expect((await nativeInput({ action: "editorSnapshot" })).focused).toBe(
        true,
      );
      // Do not repair focus or selection between the action and trusted typing.
      await nativeInput({ action: "insertText", text: "X" });
      await expect(await getCurrentState()).toEqualEditorState(
        expected.replace("|", "X|"),
      );
      expect(
        (await nativeInput({ action: "editorSnapshot" })).renderedText,
      ).toContain("X");
    }

    describe.each([false, true])("Smart lists=%s", (smart) => {
      test.each(modes)(
        "native Enter uses %s independently of the core setting",
        async (mode) => {
          await smartLists(smart);
          // Type the initial item through Chromium too, so core list metadata is
          // established naturally rather than inherited from a pasted fixture.
          await ready(mode, "|");
          await nativeInput({ action: "insertText", text: "7. Item" });
          await expect(await getCurrentState()).toEqualEditorState("7. Item|");
          await nativeInput({ action: "enter" });
          const first = mode === "start-from-1" ? 1 : 7;
          await assertThenType(`${first}. Item\n${first + 1}. |`);
        },
      );
    });

    test.each(modes)("Enter applies %s to following items", async (mode) => {
      await ready(mode, "7. one|\n15. two");
      await nativeInput({ action: "enter" });
      const expected =
        mode === "start-from-1"
          ? "1. one\n2. |\n3. two"
          : mode === "keep-first-number"
            ? "7. one\n8. |\n9. two"
            : "7. one\n8. |\n15. two";
      await assertThenType(expected);
    });

    test.each(modes)("Tab preserves the text position in %s", async (mode) => {
      await ready(mode, "8. a\n9. b\n10. c|hild");
      await nativeInput({ action: "tab" });
      const prefix = mode === "start-from-1" ? "1. a\n2. b" : "8. a\n9. b";
      await assertThenType(
        `${prefix}\n    ${mode === "disabled" ? 10 : 1}. c|hild`,
      );
    });

    test("Tab maps a three-digit marker boundary in keep-first-number", async () => {
      await setSetting({ k: "stickCursor", v: "never" });
      await ready("keep-first-number", "8. a\n9. b\n100.| child");
      await nativeInput({ action: "tab" });
      await assertThenType("8. a\n9. b\n    1.| child");
    });

    test.each(modes)(
      "Shift-Tab uses %s on the receiving level",
      async (mode) => {
        await ready(mode, "7. parent\n    4. child|\n8. next");
        await nativeInput({ action: "shiftTab" });
        const expected =
          mode === "start-from-1"
            ? "1. parent\n2. child|\n3. next"
            : mode === "keep-first-number"
              ? "7. parent\n8. child|\n9. next"
              : "7. parent\n4. child|\n8. next";
        await assertThenType(expected);
      },
    );

    test.each(modes)(
      "move command keeps the parsed level's start in %s",
      async (mode) => {
        await ready(mode, "5. a\n6. b|");
        await executeCommandById("obsidian-outliner:move-list-item-up");
        const expected =
          mode === "start-from-1"
            ? "1. b|\n2. a"
            : mode === "keep-first-number"
              ? "5. b|\n6. a"
              : "6. b|\n5. a";
        await assertThenType(expected);
      },
    );

    test.each(modes)(
      "native drag keeps the parsed level's start in %s",
      async (mode) => {
        await ready(mode, "5. a\n6. |b");
        let target = await getNativeListTarget({ line: 1, kind: "bullet" });
        const focus = { x: target.point.x + 40, y: target.point.y };
        await nativeInput({ action: "down", ...focus });
        await nativeInput({ action: "up", ...focus });
        target = await getNativeListTarget({ line: 1, kind: "bullet" });
        const destination = await getNativeListTarget({
          line: 0,
          kind: "bullet",
        });
        expect(target.matches).toBe(true);
        await nativeInput({ action: "move", ...target.point });
        await nativeInput({ action: "down", ...target.point });
        expect(await getDragAndDropSnapshot()).toMatchObject({ pending: true });
        const point = { x: destination.point.x, y: destination.point.y - 15 };
        await nativeInput({ action: "move", ...point });
        expect(await getDragAndDropSnapshot()).toMatchObject({
          active: true,
          destinationSelected: true,
        });
        await nativeInput({ action: "up", ...point });
        const expected =
          mode === "start-from-1"
            ? "1. b\n2. a"
            : mode === "keep-first-number"
              ? "5. b\n6. a"
              : "6. b\n5. a";
        expect((await getCurrentState()).value).toBe(expected);
      },
    );
  },
);

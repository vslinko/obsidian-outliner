describe.each([true, false])(
  "Unsupported list drag feedback (#531), Live Preview=%s",
  (livePreview) => {
    const notice =
      "Outliner cannot drag this list structure. Check indented text or code blocks, or move the item with cut and paste.";
    const control = ["- a", "  sometext", "- |destination"];

    beforeEach(async () => {
      await resetSettings();
      await setSetting({ k: "dnd", v: true });
      await applyState(control);
      let target = await getNativeListTarget({ line: 0, kind: "bullet" });
      if (target.livePreview !== livePreview) {
        await executeCommandById("editor:toggle-source");
        target = await getNativeListTarget({ line: 0, kind: "bullet" });
      }
      expect(target.livePreview).toBe(livePreview);
      // Reuse the existing notice/error observer; the second view is not edited.
      expect(await openDropInvalidationEditor()).toBe(true);
    });

    afterEach(async () => {
      try {
        await simulateKeydown("Escape");
        await nativeInput({ action: "reset" });
      } finally {
        await closeDropInvalidationEditor();
        await applyState(control);
        const target = await getNativeListTarget({ line: 0, kind: "bullet" });
        if (!target.livePreview)
          await executeCommandById("editor:toggle-source");
        await resetSettings();
      }
    });

    async function gesture(line: number) {
      let source = await getNativeListTarget({ line, kind: "bullet" });
      // Focus the source line so Live Preview exposes its actual marker,
      // rather than the overlapping fold affordance on an inactive parent.
      const textPoint = { x: source.point.x + 40, y: source.point.y };
      await nativeInput({ action: "move", ...textPoint });
      await nativeInput({ action: "down", ...textPoint });
      await nativeInput({ action: "up", ...textPoint });
      source = await getNativeListTarget({ line, kind: "bullet" });
      const destination = await getNativeListTarget({
        line: 0,
        kind: "bullet",
      });
      console.log("#531 native target", { line, livePreview, source });
      expect(source.matches).toBe(true);
      const point = { x: destination.point.x, y: destination.point.y - 15 };
      await nativeInput({ action: "move", ...source.point });
      await nativeInput({ action: "down", ...source.point });
      expect(await getDragAndDropSnapshot()).toMatchObject({ pending: true });
      await nativeInput({ action: "move", ...point });
      // Further moves in one rejected gesture must not spam notifications.
      await nativeInput({ action: "move", x: point.x + 2, y: point.y });
      const during = await getDragAndDropSnapshot();
      await nativeInput({ action: "up", ...point });
      return during;
    }

    test.each([0, 1])(
      "explains a rejected drag of line %s in the original Shift+Enter tree",
      async (line) => {
        // Construct the exact reported text with the existing input harness.
        await applyState(["- a|"]);
        await simulateKeydown("Shift-Enter");
        await insertText("sometext");
        await simulateKeydown("ArrowUp");
        await simulateKeydown("Shift-Enter");
        await insertText("- ");
        const original = "- a\n  - \n  sometext";
        expect((await getCurrentState()).value).toBe(original);
        // Add an unambiguous reorder target without normalizing the tree.
        await applyState(["- a", "  - ", "  sometext", "- |destination"]);
        expect(await getDropInvalidationObservations()).toEqual({
          errors: [],
          notices: [],
        });
        const during = await gesture(line);
        const observations = await getDropInvalidationObservations();
        console.log("#531 original", {
          line,
          livePreview,
          during,
          observations,
        });
        expect((await getCurrentState()).value).toBe(
          original + "\n- destination",
        );
        expect(during).toMatchObject({ active: false, pending: false });
        expect(observations).toEqual({ errors: [], notices: [notice] });
      },
    );

    test("explains the commenter's fenced bullet variant without changing its text", async () => {
      const state = ["- bla", "\t```", "\t- sss", "\t```", "- |bla 2"];
      await applyState(state);
      expect(await getDropInvalidationObservations()).toEqual({
        errors: [],
        notices: [],
      });
      const during = await gesture(0);
      const observations = await getDropInvalidationObservations();
      console.log("#531 fenced bullet", { livePreview, during, observations });
      expect((await getCurrentState()).value).toBe(
        state.join("\n").replace("|", ""),
      );
      expect(during).toMatchObject({ active: false, pending: false });
      expect(observations).toEqual({ errors: [], notices: [notice] });
    });

    test.each([
      ["ordinary continuation", control],
      [
        "plain fenced content",
        ["- bla", "\t```", "\tsss", "\t```", "- |bla 2"],
      ],
    ])("still moves %s without a warning", async (_name, state) => {
      await applyState(state);
      const during = await gesture(state.length - 1);
      expect(during).toMatchObject({ active: true, destinationSelected: true });
      expect(
        during.documents.find((doc) => doc.window === "main"),
      ).toMatchObject({ visibleDropZones: 1 });
      expect((await getCurrentState()).value).toBe(
        [state[state.length - 1], ...state.slice(0, -1)]
          .join("\n")
          .replace("|", ""),
      );
      expect(await getDropInvalidationObservations()).toEqual({
        errors: [],
        notices: [],
      });
    });
  },
);

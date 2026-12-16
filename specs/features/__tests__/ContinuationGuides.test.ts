describe("Continuation indentation guides (#483), real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    await setSetting({ k: "listLines", v: true });
  });

  afterEach(async () => {
    await resetSettings();
    await getListGuideSnapshot({ source: false });
  });

  const nativeGuides = (snapshot: ListGuideSnapshot) =>
    snapshot.lines
      .flatMap((line) => line.nativeGuides)
      .filter(
        (guide) =>
          !["none", "normal"].includes(guide.content) &&
          guide.borderColor !== "rgba(0, 0, 0, 0)" &&
          guide.borderStyle === "solid" &&
          parseFloat(guide.borderWidth) > 0 &&
          parseFloat(guide.width) > 0 &&
          parseFloat(guide.height) > 0,
      );

  test.each([false, true])(
    "a four-space continuation keeps a visible guide (source=%s)",
    async (source) => {
      const state = ["- Paragraph 1", "    Paragraph 2|"];
      await applyState(state);
      await expect(await getCurrentState()).toEqualEditorState(state);

      // Baseline: native Obsidian can render the guide in this exact fixture.
      await setSetting({ k: "listLines", v: false });
      const off = await getListGuideSnapshot({ source });
      expect(off.livePreview).toBe(!source);
      expect(off.enabled).toBe(false);
      expect(off.lines.map((line) => line.text)).toEqual([
        "- Paragraph 1",
        "    Paragraph 2",
      ]);
      expect(nativeGuides(off)).toHaveLength(1);
      expect(off.outlinerGuides).toHaveLength(0);

      await setSetting({ k: "listLines", v: true });
      const on = await getListGuideSnapshot({ source });
      expect(on.enabled).toBe(true);
      // Count visible DOM guides, not parser/CodeMirror model coordinates.
      expect(nativeGuides(on).length + on.outlinerGuides.length).toBe(1);
      const continuation = on.lines[1].rect;
      for (const guide of on.outlinerGuides) {
        expect(guide.x).toBeGreaterThanOrEqual(continuation.x);
        expect(guide.x + guide.width).toBeLessThan(
          continuation.x + continuation.width,
        );
        expect(guide.y).toBeLessThan(continuation.y + continuation.height);
        expect(guide.y + guide.height).toBeGreaterThan(continuation.y);
      }
      await expect(await getCurrentState()).toEqualEditorState(state);
    },
    15000,
  );

  test.each([false, true])(
    "a continuation with nested bullets has no duplicate guides (source=%s)",
    async (source) => {
      await applyState(["- Paragraph 1", "    Paragraph 2", "    - Child|"]);
      const snapshot = await getListGuideSnapshot({ source });
      expect(snapshot.enabled).toBe(true);
      expect(nativeGuides(snapshot)).toHaveLength(0);
      expect(snapshot.outlinerGuides).toHaveLength(1);
    },
    15000,
  );
});

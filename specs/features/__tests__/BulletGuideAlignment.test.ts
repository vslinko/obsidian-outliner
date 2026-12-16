describe("Bullet-to-bullet guide alignment (#501), real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
  });

  afterEach(async () => {
    await resetSettings();
    await getListGuideSnapshot({ source: false });
  });

  test("root and child guide strokes line up with their parent bullets", async () => {
    const state = [
      "# Discussion / Notes|",
      "",
      "- First root bullet",
      "- Second root bullet",
      "    - First child",
      "    - Second child",
      "    - Third child",
      "        - Nested child",
      "- Last root bullet",
    ];
    await applyState(state);
    await setSetting({ k: "listLines", v: false });
    const off = await getListGuideSnapshot({ source: false });
    expect(off.livePreview).toBe(true);
    expect(off.enabled).toBe(false);
    expect(off.outlinerGuides).toHaveLength(0);

    await setSetting({ k: "listLines", v: true });
    const on = await getListGuideSnapshot({ source: false });
    expect(on.livePreview).toBe(true);
    expect(on.enabled).toBe(true);
    expect(on.outlinerGuides).toHaveLength(2);
    await expect(await getCurrentState()).toEqualEditorState(state);

    // Measure the painted pseudo-element, not the marker wrapper or CM coords.
    const offsets = ["Second root bullet", "Third child"].map((text, index) => {
      const line = on.lines.find((line) => line.text.includes(text));
      expect(line.bullets).toHaveLength(1);
      const bullet = line.bullets[0];
      expect(bullet.content).not.toMatch(/^(none|normal)$/);
      expect(bullet.transform).toBe("none");
      expect(parseFloat(bullet.width)).toBeGreaterThan(0);
      expect(bullet.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
      const center =
        bullet.rect.x + parseFloat(bullet.left) + parseFloat(bullet.width) / 2;
      const guide = on.outlinerGuides[index];
      // Current CSS paints a 1px stroke inside a wider clickable element.
      expect(guide.backgroundImage).toMatch(/linear-gradient.* 1px,/);
      expect(guide.backgroundPositionX).toMatch(/px$/);
      expect(guide.height).toBeGreaterThan(0);
      expect(guide.y).toBeGreaterThan(line.rect.y);
      return guide.x + parseFloat(guide.backgroundPositionX) + 0.5 - center;
    });
    console.log("#501 guide stroke minus bullet centers (px)", offsets);
    for (const offset of offsets) {
      expect(Math.abs(offset)).toBeLessThanOrEqual(1);
    }
  }, 15000);
});

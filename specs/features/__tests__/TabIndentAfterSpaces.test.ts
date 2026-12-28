// The isolated vault indents with spaces. Obsidian's default is a tab.
describe("tab indentation in a list indented with spaces, real Obsidian", () => {
  beforeEach(async () => {
    await resetSettings();
    await applyState("- parent|\n  - child");
    await getNativeListTarget({ line: 0, kind: "fold" });
    await nativeInput({ action: "editorSetup", useTab: true });
  });

  afterEach(async () => {
    try {
      await nativeInput({ action: "editorRestore" });
    } finally {
      await nativeInput({ action: "reset" });
      await resetSettings();
    }
  });

  // Live Preview draws one bullet per line that Obsidian reads as an item.
  async function expectBulletOnEachLine() {
    const { lines } = await getListGuideSnapshot({ source: false });
    expect(lines.map((line) => line.bullets.length)).toEqual(
      lines.map(() => 1),
    );
    const lefts = lines.map((line) => line.bullets[0].rect.x);
    expect(lefts[lefts.length - 1]).toBeGreaterThan(lefts[lefts.length - 2]);
  }

  test.each([1, 2, 3])(
    "Tab nests a root item with %i leading spaces",
    async (width) => {
      const indent = " ".repeat(width);
      await applyState([`${indent}- First`, `${indent}- Mo|ved`]);

      await simulateKeydown("Tab");
      await expect(await getCurrentState()).toEqualEditorState([
        `${indent}- First`,
        `${indent}    - Mo|ved`,
      ]);
      await expectBulletOnEachLine();

      await simulateKeydown("Shift-Tab");
      await expect(await getCurrentState()).toEqualEditorState([
        `${indent}- First`,
        `${indent}- Mo|ved`,
      ]);
    },
  );

  test.each([2, 3, 4])(
    "an item dropped inside a child with %i leading spaces is nested",
    async (width) => {
      const indent = " ".repeat(width);
      await setSetting({ k: "dnd", v: true });
      await applyState(["- Dragged", "- Parent|", `${indent}- Child`]);

      await drag({ from: { line: 0, ch: 0 } });
      await move({ to: { line: 2, ch: 0 }, offsetX: 200, offsetY: 15 });
      await drop();
      await expect(await getCurrentState()).toEqualEditorState([
        "- Parent|",
        `${indent}- Child`,
        `${indent}    - Dragged`,
      ]);
      await expectBulletOnEachLine();
    },
  );
});

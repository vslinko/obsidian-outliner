// Preserve the whitespace in wuju's four examples from #532, rather than
// normalizing tabs to spaces before the parser or editor sees them.
const examples = [
  { name: "all spaces", first: "    ", second: "    ", child: "        " },
  { name: "all tabs", first: "\t", second: "\t", child: "\t\t" },
  { name: "one tab parent", first: "\t", second: "    ", child: "        " },
  { name: "one space parent", first: "\t", second: "    ", child: "\t\t" },
];

describe.each([false, true])(
  "mixed indentation (#532), Source=%s",
  (source) => {
    beforeEach(async () => {
      await resetSettings();
      await applyState("- parent|\n    - child");
      await getNativeListTarget({ line: 0, kind: "fold" });
      await nativeInput({ action: "editorSetup" });
      await getListGuideSnapshot({ source });
    });

    afterEach(async () => {
      try {
        await nativeInput({ action: "editorRestore" });
      } finally {
        await nativeInput({ action: "reset" });
        await resetSettings();
        await getListGuideSnapshot({ source: false });
      }
    });

    test.each(["moveListDown", "moveListUp"] as const)(
      "%s keeps a column-zero cursor on the moved line when sticky cursor is disabled",
      async (action) => {
        await setSetting({ k: "stickCursor", v: "never" });
        await applyState(
          action === "moveListDown"
            ? ["- root", "|\t  - A", "  - B"]
            : ["- root", "\t- A", "|  - B"],
        );
        await selectTestEditor({ window: "main", focus: true });
        await nativeInput({ action });
        await expect(await getCurrentState()).toEqualEditorState(
          action === "moveListDown"
            ? ["- root", "  - B", "|  - A"]
            : ["- root", "|\t- B", "\t- A"],
        );
      },
    );

    test.each(["moveListDown", "moveListUp"] as const)(
      "%s rebases a mixed subtree across parents with different indentation widths",
      async (action) => {
        const sourceTree = [
          "- source",
          "\t- mo|ved",
          "\t  note",
          "        - child",
        ];
        const destination = ["- destination", "  - existing"];
        await applyState(
          action === "moveListDown"
            ? [...sourceTree, ...destination]
            : [...destination, ...sourceTree],
        );
        await selectTestEditor({ window: "main", focus: true });
        await nativeInput({ action });
        await new Promise((resolve) => setTimeout(resolve, 100));
        const rendered = await nativeInput({ action: "editorSnapshot" });
        console.log("#532 cross-parent", {
          source,
          action,
          rendered,
          state: await getCurrentState(),
        });
        expect(rendered).toMatchObject({
          focused: true,
          livePreview: !source,
          tabSize: 4,
        });
        expect(rendered.renderedText).toContain("child");
        await expect(await getCurrentState()).toEqualEditorState([
          ...(action === "moveListDown" ? ["- source"] : []),
          "- destination",
          ...(action === "moveListUp" ? ["  - existing"] : []),
          "  - mo|ved",
          "    note",
          "      - child",
          ...(action === "moveListDown" ? ["  - existing"] : ["- source"]),
        ]);
      },
    );

    test("unequal-width siblings stay siblings when a note cursor is moved", async () => {
      await applyState([
        "- root",
        "\t- A",
        "\t  no|te",
        "        - child",
        "  - B",
      ]);
      await selectTestEditor({ window: "main", focus: true });
      await nativeInput({ action: "moveListDown" });
      await expect(await getCurrentState()).toEqualEditorState([
        "- root",
        "  - B",
        "  - A",
        "    no|te",
        "      - child",
      ]);
      // Reparse after the first move: A must be B's sibling, not B's child.
      await nativeInput({ action: "moveListUp" });
      await expect(await getCurrentState()).toEqualEditorState([
        "- root",
        "  - A",
        "    no|te",
        "      - child",
        "  - B",
      ]);
    });

    test.each(examples)(
      "$name: native movement preserves both subtrees and the cursor after reparsing",
      async ({ name, first, second, child }) => {
        const firstTree = [
          `${first}- Level 2.1|`,
          `${child}- Item 2.1.1`,
          `${child}- Item 2.1.2`,
          `${child}- Item 2.1.3`,
        ];
        const secondTree = [
          `${second}- Level 2.2`,
          `${child}- Item 2.2.1`,
          `${child}- Item 2.2.2`,
          `${child}- Item 2.2.3`,
        ];
        const before = ["- Level 1", ...firstTree, ...secondTree];
        await applyState(before);
        await selectTestEditor({ window: "main", focus: true });

        const observe = async (stage: string) => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          const rendered = await nativeInput({ action: "editorSnapshot" });
          const state = await getCurrentState();
          console.log("#532", { name, source, stage, rendered, state });
          expect(rendered).toMatchObject({
            focused: true,
            livePreview: !source,
            vimMode: false,
            useTab: false,
            tabSize: 4,
          });
          return rendered.renderedText;
        };
        expect(await observe("before")).toContain("Item 2.1.3");
        await nativeInput({ action: "moveListDown" });
        const afterDown = await observe("down");
        await expect(await getCurrentState()).toEqualEditorState([
          "- Level 1",
          ...secondTree,
          ...firstTree,
        ]);
        expect(afterDown.indexOf("Level 2.2")).toBeLessThan(
          afterDown.indexOf("Level 2.1"),
        );
        expect(afterDown).toContain("Item 2.1.3");

        await nativeInput({ action: "moveListUp" });
        const afterUp = await observe("up");
        await expect(await getCurrentState()).toEqualEditorState(before);
        expect(afterUp.indexOf("Level 2.1")).toBeLessThan(
          afterUp.indexOf("Level 2.2"),
        );
      },
      15000,
    );
  },
);

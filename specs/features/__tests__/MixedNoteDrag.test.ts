import { writeFile } from "node:fs/promises";

import NativeInput from "../../../tests/jest/native-input";

// The conditional fixture from #598's confirmation, not the reporter's private
// note. Only the note's prefix differs from its item's literal indentation.
const fixtures = [
  {
    name: "spaces",
    child: "    ",
    grandchild: "        ",
    note: "            ",
  },
  { name: "tabs", child: "\t", grandchild: "\t\t", note: "\t\t\t" },
  { name: "mixed", child: "\t", grandchild: "\t      ", note: "\t\t\t" },
];

describe.each([true, false])(
  "Mixed note drag (#598), Live Preview=%s",
  (livePreview) => {
    const native = new NativeInput();

    beforeEach(async () => {
      await resetSettings();
      await setSetting({ k: "dnd", v: true });
      await setSetting({ k: "debug", v: true });
      await applyState("- |Parent A\n- Parent C");
      await getNativeListTarget({ line: 0, kind: "bullet" });
      await nativeInput({ action: "editorSetup" });
      const target = await getNativeListTarget({ line: 0, kind: "bullet" });
      if (target.livePreview !== livePreview)
        await executeCommandById("editor:toggle-source");
      expect((await nativeInput({ action: "editorSnapshot" })).tabSize).toBe(4);
    });

    afterEach(async () => {
      try {
        await simulateKeydown("Escape");
        await closeDropInvalidationEditor();
        await nativeInput({ action: "editorRestore" });
      } finally {
        native.close();
        await nativeInput({ action: "reset" });
        await resetSettings();
        await getListGuideSnapshot({ source: false });
      }
    });

    async function evidence(name: string) {
      const state = await getCurrentState();
      const drag = await getDragAndDropSnapshot();
      const rendered = await nativeInput({ action: "editorSnapshot" });
      const observations = await getDropInvalidationObservations();
      const result = { state, drag, rendered, observations };
      console.log("#598", name, JSON.stringify(result));
      if (process.env.OUTLINER_TEST_ARTIFACTS) {
        const connection = await native.find("main");
        const { data } = await connection.send("Page.captureScreenshot");
        const path = `${process.env.OUTLINER_TEST_ARTIFACTS}/${name}-${livePreview}`;
        await writeFile(`${path}.json`, JSON.stringify(result, null, 2));
        await writeFile(`${path}.png`, Buffer.from(data, "base64"));
      }
      return result;
    }

    async function expectSaved(expected: string) {
      const connection = await native.find("main");
      let saved: string | undefined;
      for (let attempt = 0; attempt < 200; attempt++) {
        saved = await connection.evaluate(
          "app.vault.adapter.read(app.workspace.activeEditor.file.path)",
        );
        if (saved === expected) break;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(saved).toBe(expected);
    }

    test.each(fixtures)(
      "moves the entire $name subtree and its note",
      async ({ name, child, grandchild, note }) => {
        const subtree = [
          "- Parent A",
          `${child}- Child A`,
          `${grandchild}- Grandchild A`,
          `${note}continuation`,
        ];
        const others = ["- Parent B", `${child}- Child B`, "- Parent C"];
        await applyState(
          [...subtree, ...others].join("\n").replace("Parent A", "|Parent A"),
        );
        expect(await openDropInvalidationEditor()).toBe(true);
        const source = await getNativeListTarget({ line: 0, kind: "bullet" });
        const destination = await getNativeListTarget({
          line: 6,
          kind: "bullet",
        });
        expect(source).toMatchObject({ matches: true, livePreview });
        expect(destination.matches).toBe(true);
        await evidence(`${name}-before`);
        await nativeInput({ action: "move", ...source.point });
        await nativeInput({ action: "down", ...source.point });
        expect((await getDragAndDropSnapshot()).pending).toBe(true);
        // Same root-level x as the source, below the final external sibling.
        const point = { x: source.point.x, y: destination.point.y + 16 };
        await nativeInput({ action: "move", ...point });
        const during = await evidence(`${name}-during`);
        await nativeInput({ action: "up", ...point });
        const after = await evidence(`${name}-after`);
        // Assert the actual document first: a rejected gesture on main is a no-op.
        const expected = [...others, ...subtree].join("\n");
        expect(after.state.value).toBe(expected);
        expect(during.drag).toMatchObject({
          active: true,
          destinationSelected: true,
        });
        expect(
          during.drag.documents.find((doc) => doc.window === "main"),
        ).toMatchObject({
          visibleDropZones: 1,
          draggingLines: 4,
        });
        expect(after.drag).toMatchObject({ active: false, pending: false });
        expect(after.observations).toEqual({ errors: [], notices: [] });
        expect(after.rendered.renderedText.indexOf("Parent C")).toBeLessThan(
          after.rendered.renderedText.indexOf("Parent A"),
        );
        // The real vault must also receive the full, byte-for-byte reordered text.
        await expectSaved(expected);
      },
      20000,
    );

    test("preserves extra TAB-indented code across a nonaligned drop", async () => {
      await applyState([
        "- |Parent A",
        "\t- Child A",
        "\t      - Grandchild A",
        "\t\t\tcontinuation",
        "\t\t\t",
        "\t\t\t\tcode",
        "- Parent B",
        "  - Child B",
        "- Parent C",
      ]);
      expect(await openDropInvalidationEditor()).toBe(true);
      const source = await getNativeListTarget({ line: 0, kind: "bullet" });
      const destination = await getNativeListTarget({
        line: 7,
        kind: "bullet",
      });
      expect(source).toMatchObject({ matches: true, livePreview });
      expect(destination.matches).toBe(true);
      await evidence("code-before");
      await nativeInput({ action: "move", ...source.point });
      await nativeInput({ action: "down", ...source.point });
      expect((await getDragAndDropSnapshot()).pending).toBe(true);
      const point = { x: destination.point.x, y: destination.point.y - 15 };
      await nativeInput({ action: "move", ...point });
      const during = await evidence("code-during");
      await nativeInput({ action: "up", ...point });
      const after = await evidence("code-after");
      const expected = [
        "- Parent B",
        "  - Parent A",
        "      - Child A",
        "            - Grandchild A",
        "              continuation",
        "              ",
        "                  code",
        "  - Child B",
        "- Parent C",
      ].join("\n");
      expect(after.state.value).toBe(expected);
      expect(during.drag).toMatchObject({
        active: true,
        destinationSelected: true,
      });
      expect(after.drag).toMatchObject({ active: false, pending: false });
      expect(after.observations).toEqual({ errors: [], notices: [] });
      expect(after.rendered.renderedText).toContain("code");
      await expectSaved(expected);
    }, 20000);

    test.each(["child-to-root", "parent-inside-sibling"])(
      "rebases mixed notes when dragging %s",
      async (name) => {
        const toRoot = name === "child-to-root";
        await applyState([
          toRoot ? "- Parent A" : "- |Parent A",
          toRoot ? "\t- |Child A" : "\t- Child A",
          "\t      - Grandchild A",
          "\t\t\tcontinuation",
          "- Parent B",
          "\t- Child B",
          "- Parent C",
        ]);
        expect(await openDropInvalidationEditor()).toBe(true);
        const source = await getNativeListTarget({
          line: toRoot ? 1 : 0,
          kind: "bullet",
        });
        const destination = await getNativeListTarget({
          line: 6,
          kind: "bullet",
        });
        const level = await getNativeListTarget({
          line: toRoot ? 0 : 1,
          kind: "bullet",
        });
        expect(source).toMatchObject({ matches: true, livePreview });
        const point = { x: level.point.x, y: destination.point.y + 16 };
        await evidence(`${name}-before`);
        await nativeInput({ action: "move", ...source.point });
        await nativeInput({ action: "down", ...source.point });
        expect((await getDragAndDropSnapshot()).pending).toBe(true);
        await nativeInput({ action: "move", ...point });
        const during = await evidence(`${name}-during`);
        await nativeInput({ action: "up", ...point });
        const after = await evidence(`${name}-after`);
        const expected = toRoot
          ? "- Parent A\n- Parent B\n\t- Child B\n- Parent C\n- Child A\n      - Grandchild A\n\t\tcontinuation"
          : "- Parent B\n\t- Child B\n- Parent C\n    - Parent A\n    \t- Child A\n    \t      - Grandchild A\n    \t\t\tcontinuation";
        expect(after.state.value).toBe(expected);
        expect(during.drag).toMatchObject({
          active: true,
          destinationSelected: true,
        });
        expect(
          during.drag.documents.find((doc) => doc.window === "main"),
        ).toMatchObject({
          visibleDropZones: 1,
          draggingLines: toRoot ? 3 : 4,
        });
        expect(after.drag).toMatchObject({ active: false, pending: false });
        expect(after.observations).toEqual({ errors: [], notices: [] });
        expect(after.rendered.renderedText).toContain("continuation");
        await expectSaved(expected);
      },
      20000,
    );
  },
);

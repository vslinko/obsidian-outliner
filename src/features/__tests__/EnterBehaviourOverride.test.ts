import type { Editor, Plugin } from "obsidian";

import { EditorState, Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";

import { makeLogger, makeSettings } from "../../__mocks__";
import { MyEditor, MyEditorRange, getEditorFromState } from "../../editor";
import { CreateNewItem } from "../../operations/CreateNewItem";
import { OutdentListIfItsEmpty } from "../../operations/OutdentListIfItsEmpty";
import { ChangesApplicator } from "../../services/ChangesApplicator";
import { IMEDetector } from "../../services/IMEDetector";
import { ObsidianSettings } from "../../services/ObsidianSettings";
import { OperationPerformer } from "../../services/OperationPerformer";
import { Parser } from "../../services/Parser";
import { Settings } from "../../services/Settings";
import { EnterBehaviourOverride } from "../EnterBehaviourOverride";

jest.mock("obsidian", () => ({ editorInfoField: {} }), { virtual: true });
jest.mock("../../editor", () => {
  const actual = jest.requireActual("../../editor");
  return {
    ...actual,
    getEditorFromState: jest.fn(),
  };
});

interface MockElement {
  classList: { contains: (cls: string) => boolean };
  parentElement: MockElement | null;
  querySelectorAll: (selector: string) => MockElement[];
  closest: (selector: string) => MockElement | null;
}

function makeMockElement(
  classes: string[],
  options: {
    parentElement?: MockElement | null;
    querySelectorAll?: (selector: string) => MockElement[];
    closest?: (selector: string) => MockElement | null;
  } = {},
): MockElement {
  const classSet = new Set(classes);
  const el: MockElement = {
    classList: { contains: (cls: string) => classSet.has(cls) },
    parentElement: options.parentElement ?? null,
    querySelectorAll: options.querySelectorAll ?? (() => []),
    closest: options.closest ?? (() => null),
  };
  return el;
}

function makeStatefulEditor(
  text: string,
  cursorLine: number,
  cursorCh: number,
) {
  let lines = text.split("\n");
  let selections = [
    {
      anchor: { line: cursorLine, ch: cursorCh },
      head: { line: cursorLine, ch: cursorCh },
    },
  ];

  const posToOffset = (pos: { line: number; ch: number }) => {
    let offset = 0;
    for (let i = 0; i < pos.line; i++) {
      offset += lines[i].length + 1;
    }
    return offset + pos.ch;
  };

  const offsetToPos = (offset: number) => {
    let remaining = offset;
    for (let i = 0; i < lines.length; i++) {
      if (remaining <= lines[i].length) {
        return { line: i, ch: remaining };
      }
      remaining -= lines[i].length + 1;
    }
    return { line: lines.length - 1, ch: lines[lines.length - 1].length };
  };

  return {
    getValue: () => lines.join("\n"),
    getCursor: () => ({ ...selections[0].head }),
    getLine: (n: number) => lines[n],
    lastLine: () => lines.length - 1,
    listSelections: () =>
      selections.map((s) => ({
        anchor: { ...s.anchor },
        head: { ...s.head },
      })),
    getRange: (
      from: { line: number; ch: number },
      to: { line: number; ch: number },
    ) => lines.join("\n").slice(posToOffset(from), posToOffset(to)),
    replaceRange: (
      replacement: string,
      from: { line: number; ch: number },
      to: { line: number; ch: number },
    ) => {
      const value = lines.join("\n");
      const next =
        value.slice(0, posToOffset(from)) +
        replacement +
        value.slice(posToOffset(to));
      lines = next.split("\n");
    },
    setSelections: (next: typeof selections) => {
      selections = next.map((s) => ({
        anchor: { ...s.anchor },
        head: { ...s.head },
      }));
    },
    offsetToPos,
    posToOffset,
  };
}

describe("MyEditor.isImageEmbedSelected", () => {
  test("returns true when the editor wrapper has mod-image-selected", () => {
    const editorEl = makeMockElement([
      "markdown-source-view",
      "mod-cm6",
      "mod-image-selected",
    ]);
    const viewDom = makeMockElement(["cm-editor"], { parentElement: editorEl });
    const contentDom = makeMockElement(["cm-content"]);
    const editor = new MyEditor({
      cm: { dom: viewDom, contentDOM: contentDom },
    } as unknown as Editor);

    expect(editor.isImageEmbedSelected()).toBe(true);
  });

  test("returns true when contentDOM owns a selected image-embed", () => {
    const editorEl = makeMockElement(["markdown-source-view", "mod-cm6"]);
    const viewDom = makeMockElement(["cm-editor"], { parentElement: editorEl });
    const contentDom = makeMockElement(["cm-content"]);
    const embed = makeMockElement(
      ["internal-embed", "image-embed", "is-selected"],
      { closest: (sel) => (sel === ".cm-content" ? contentDom : null) },
    );
    contentDom.querySelectorAll = (sel) =>
      sel === ".image-embed.is-selected" ? [embed] : [];
    const editor = new MyEditor({
      cm: { dom: viewDom, contentDOM: contentDom },
    } as unknown as Editor);

    expect(editor.isImageEmbedSelected()).toBe(true);
  });

  test("returns false when a selected image-embed belongs to a nested editor", () => {
    const editorEl = makeMockElement(["markdown-source-view", "mod-cm6"]);
    const viewDom = makeMockElement(["cm-editor"], { parentElement: editorEl });
    const contentDom = makeMockElement(["cm-content"]);
    const nestedContentDom = makeMockElement(["cm-content"]);
    const embed = makeMockElement(["image-embed", "is-selected"], {
      closest: (sel) => (sel === ".cm-content" ? nestedContentDom : null),
    });
    contentDom.querySelectorAll = (sel) =>
      sel === ".image-embed.is-selected" ? [embed] : [];
    const editor = new MyEditor({
      cm: { dom: viewDom, contentDOM: contentDom },
    } as unknown as Editor);

    expect(editor.isImageEmbedSelected()).toBe(false);
  });

  test.each(["nested-first", "owned-first"])(
    "finds the owned selected image among nested matches (%s)",
    (order) => {
      const viewDom = makeMockElement(["cm-editor"]);
      const contentDom = makeMockElement(["cm-content"]);
      const nestedContentDom = makeMockElement(["cm-content"]);
      const owned = makeMockElement(["image-embed", "is-selected"], {
        closest: (sel) => (sel === ".cm-content" ? contentDom : null),
      });
      const nested = makeMockElement(["image-embed", "is-selected"], {
        closest: (sel) => (sel === ".cm-content" ? nestedContentDom : null),
      });
      contentDom.querySelectorAll = (sel) =>
        sel === ".image-embed.is-selected"
          ? order === "nested-first"
            ? [nested, owned]
            : [owned, nested]
          : [];
      const editor = new MyEditor({
        cm: { dom: viewDom, contentDOM: contentDom },
      } as unknown as Editor);

      expect(editor.isImageEmbedSelected()).toBe(true);
    },
  );

  test("returns false when no image embed is selected or view is absent", () => {
    const editorEl = makeMockElement(["markdown-source-view", "mod-cm6"]);
    const viewDom = makeMockElement(["cm-editor"], { parentElement: editorEl });
    const contentDom = makeMockElement(["cm-content"]);
    const withUnselected = new MyEditor({
      cm: { dom: viewDom, contentDOM: contentDom },
    } as unknown as Editor);
    const withoutView = new MyEditor({} as unknown as Editor);

    expect(withUnselected.isImageEmbedSelected()).toBe(false);
    expect(withoutView.isImageEmbedSelected()).toBe(false);
  });
});

describe("EnterBehaviourOverride", () => {
  async function setup(options: {
    overrideEnterBehaviour?: boolean;
    imeOpened?: boolean;
    imageEmbedSelected?: boolean;
    editorMissing?: boolean;
    cursorCh?: number;
  }) {
    const settings = {
      ...makeSettings(),
      overrideEnterBehaviour: options.overrideEnterBehaviour ?? true,
      enterOutdentsEmptyListItem: true,
    } as unknown as Settings;
    const imeDetector = {
      isOpened: () => options.imeOpened ?? false,
    } as unknown as IMEDetector;
    const obsidianSettings = {
      getDefaultIndentChars: () => "  ",
    } as unknown as ObsidianSettings;
    const parser = new Parser(makeLogger(), settings);
    const parseSpy = jest.spyOn(parser, "parse");
    const operationPerformer = new OperationPerformer(
      parser,
      new ChangesApplicator(),
    );
    const evalSpy = jest.spyOn(operationPerformer, "applyOperation");
    const registerEditorExtension = jest.fn();
    const plugin = { registerEditorExtension } as unknown as Plugin;

    const feature = new EnterBehaviourOverride(
      plugin,
      settings,
      imeDetector,
      obsidianSettings,
      parser,
      operationPerformer,
    );
    await feature.load();

    const extension = registerEditorExtension.mock.calls[0][0] as Extension;
    const state = EditorState.create({
      doc: "- ![[fixture.png]]",
      extensions: [extension],
    });
    const enterBinding = state
      .facet(keymap)
      .flat()
      .find((binding) => binding.key === "Enter");
    if (!enterBinding?.run) {
      throw new Error("Missing Enter key binding");
    }

    const editorEl = makeMockElement(
      options.imageEmbedSelected
        ? ["markdown-source-view", "mod-cm6", "mod-image-selected"]
        : ["markdown-source-view", "mod-cm6"],
    );
    const viewDom = makeMockElement(["cm-editor"], { parentElement: editorEl });
    const contentDom = makeMockElement(["cm-content"]);
    const backing = Object.assign(
      makeStatefulEditor("- ![[fixture.png]]", 0, options.cursorCh ?? 2),
      {
        cm: { state, dom: viewDom, contentDOM: contentDom },
      },
    );
    const editor = Object.assign(new MyEditor(backing as unknown as Editor), {
      getZoomRange: (): MyEditorRange | null => null,
    }) as unknown as MyEditor;

    jest
      .mocked(getEditorFromState)
      .mockReturnValue(options.editorMissing ? null : editor);

    const view = { state };
    const handled = enterBinding.run(view as unknown as EditorView);

    return { handled, parseSpy, evalSpy, backing };
  }

  test("yields Enter to Obsidian when an image embed is selected", async () => {
    const { handled, parseSpy, evalSpy, backing } = await setup({
      imageEmbedSelected: true,
    });

    expect(handled).toBe(false);
    expect(parseSpy).not.toHaveBeenCalled();
    expect(evalSpy).not.toHaveBeenCalled();
    expect(backing.getValue()).toBe("- ![[fixture.png]]");
  });

  test("handles Enter normally when cursor is next to an unselected image embed", async () => {
    const { handled, parseSpy, evalSpy, backing } = await setup({
      imageEmbedSelected: false,
      cursorCh: "- ![[fixture.png]]".length,
    });

    expect(handled).toBe(true);
    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect(evalSpy.mock.calls.map(([, op]) => op.constructor)).toEqual([
      OutdentListIfItsEmpty,
      CreateNewItem,
    ]);
    expect(backing.getValue()).toBe("- ![[fixture.png]]\n- ");
  });

  test("returns false when overrideEnterBehaviour is disabled, IME is open, or editor is absent", async () => {
    for (const opts of [
      { overrideEnterBehaviour: false, imageEmbedSelected: false },
      { imeOpened: true, imageEmbedSelected: false },
      { editorMissing: true },
    ]) {
      const { handled, parseSpy, evalSpy } = await setup(opts);
      expect(handled).toBe(false);
      expect(parseSpy).not.toHaveBeenCalled();
      expect(evalSpy).not.toHaveBeenCalled();
    }
  });
});

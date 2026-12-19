import { Command, Plugin } from "obsidian";

import { makeEditor, makeLogger, makeSettings } from "../../__mocks__";
import { MyEditor } from "../../editor";
import { ChangesApplicator } from "../../services/ChangesApplicator";
import { ObsidianSettings } from "../../services/ObsidianSettings";
import { OperationPerformer } from "../../services/OperationPerformer";
import { Parser } from "../../services/Parser";
import { ListsMovementCommands } from "../ListsMovementCommands";

jest.mock("../../utils/createEditorCallback", () => ({
  createEditorCallback: (callback: unknown) => callback,
}));

test("only Up/Down opt into columns and read tab size on each command", async () => {
  const commands = new Map<string, Command>();
  const plugin = {
    addCommand: (command: Command) => commands.set(command.id, command),
  } as unknown as Plugin;
  const editor = makeEditor({
    text: "- root\n\t- A\n        - child\n    - B",
    cursor: { line: 1, ch: 4 },
  });
  const parser = new Parser(makeLogger(), makeSettings());
  const parse = jest.spyOn(parser, "parse");
  const applicator = new ChangesApplicator();
  const applyChanges = jest
    .spyOn(applicator, "apply")
    .mockImplementation(() => {});
  const performer = new OperationPerformer(parser, applicator);
  let tabSize = 4;
  const obsidianSettings = {
    getTabsSettings: () => ({ useTab: false, tabSize }),
    getDefaultIndentChars: () => " ".repeat(tabSize),
  } as ObsidianSettings;
  await new ListsMovementCommands(plugin, obsidianSettings, performer).load();
  const run = (id: string, target = editor) => {
    const callback = commands.get(id).editorCallback as unknown as (
      editor: MyEditor,
    ) => boolean;
    callback(target);
  };

  run("move-list-item-down");
  expect(parse).toHaveBeenLastCalledWith(editor, editor.getCursor(), {
    listItemIndentation: "columns",
    tabSize: 4,
  });
  tabSize = 8;
  run("move-list-item-up");
  expect(parse).toHaveBeenLastCalledWith(editor, editor.getCursor(), {
    listItemIndentation: "columns",
    tabSize: 8,
  });
  for (const direction of ["down", "up"]) {
    const source = ["- source", "\t- moved", "\t\t- child"];
    const destination = ["- destination", "  - existing"];
    const input =
      direction === "down"
        ? [...source, ...destination]
        : [...destination, ...source];
    const target = makeEditor({
      text: input.join("\n"),
      cursor: { line: direction === "down" ? 1 : 3, ch: 5 },
    });
    applyChanges.mockClear();
    run(`move-list-item-${direction}`, target);
    expect(applyChanges).toHaveBeenCalledTimes(1);
    expect(applyChanges.mock.calls[0][2].print()).toBe(
      [
        ...(direction === "down" ? ["- source"] : []),
        "- destination",
        ...(direction === "up" ? ["  - existing"] : []),
        "  - moved",
        "          - child",
        ...(direction === "down" ? ["  - existing"] : ["- source"]),
      ].join("\n"),
    );
  }
  for (const id of ["indent-list", "outdent-list"]) {
    run(id);
    expect(parse).toHaveBeenLastCalledWith(
      editor,
      editor.getCursor(),
      undefined,
    );
    expect(parse.mock.results[parse.mock.results.length - 1].value).toBeNull();
  }
});

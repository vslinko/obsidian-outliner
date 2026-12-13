import { MyEditor } from "./editor";
import { Logger } from "./services/Logger";
import { Parser } from "./services/Parser";
import { Settings } from "./services/Settings";

export interface EditorMockParams {
  text: string;
  cursor: { line: number; ch: number };
  getAllFoldedLines?: () => number[];
}

export function makeEditor(params: EditorMockParams): MyEditor {
  const text = params.text;
  const cursor = { ...params.cursor };

  const editor: Pick<
    MyEditor,
    | "getCursor"
    | "listSelections"
    | "getLine"
    | "lastLine"
    | "getAllFoldedLines"
  > & { lineCount: () => number } = {
    getCursor: () => cursor,
    listSelections: () => [{ anchor: cursor, head: cursor }],
    getLine: (l: number) => text.split("\n")[l],
    lastLine: () => text.split("\n").length - 1,
    lineCount: () => text.split("\n").length,
    getAllFoldedLines: params.getAllFoldedLines || (() => []),
  };

  return editor as unknown as MyEditor;
}

export function makeLogger(): Logger {
  const log = jest.fn<ReturnType<Logger["log"]>, Parameters<Logger["log"]>>();

  const logger: Pick<Logger, "log" | "bind"> = {
    log,
    bind: jest
      .fn<ReturnType<Logger["bind"]>, Parameters<Logger["bind"]>>()
      .mockImplementation((method: string) => log.bind(null, method)),
  };

  return logger as unknown as Logger;
}

export function makeSettings(): Settings {
  const settings: Pick<ReturnType<Settings["getValues"]>, "stickCursor"> = {
    stickCursor: "bullet-and-checkbox",
  };
  return settings as unknown as Settings;
}

export function makeRoot(options: {
  editor: MyEditor;
  settings?: Settings;
  logger?: Logger;
}) {
  const { logger, editor, settings } = {
    logger: makeLogger(),
    settings: makeSettings(),
    ...options,
  };

  return new Parser(logger, settings).parse(editor);
}

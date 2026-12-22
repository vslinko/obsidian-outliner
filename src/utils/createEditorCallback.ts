import { Editor } from "obsidian";

import { MyEditor } from "../editor";
import { EditorCommandEvents } from "../services/EditorCommandEvents";

export function createEditorCallback(
  cb: (editor: MyEditor) => boolean,
  events: EditorCommandEvents,
) {
  return (editor: Editor) => {
    const myEditor = new MyEditor(editor);
    const event = events.consume(myEditor);
    const shouldStopPropagation = cb(myEditor);

    if (!shouldStopPropagation && event) {
      myEditor.triggerOnKeyDown(event);
    }
  };
}

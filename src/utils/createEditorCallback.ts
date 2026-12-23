import { Editor } from "obsidian";

import { MyEditor } from "../editor";

const handledEvents = new WeakSet<Event>();

export function createEditorCallback(cb: (editor: MyEditor) => boolean) {
  return (editor: Editor) => {
    const myEditor = new MyEditor(editor);
    const event = window.event;
    const fallbackEvent =
      event?.type === "keydown" &&
      !handledEvents.has(event) &&
      myEditor.isEventFromEditor(event)
        ? (event as KeyboardEvent)
        : null;
    // Consume before running the operation so nested commands cannot replay it.
    if (fallbackEvent) handledEvents.add(fallbackEvent);
    const shouldStopPropagation = cb(myEditor);

    if (!shouldStopPropagation && fallbackEvent) {
      myEditor.triggerOnKeyDown(fallbackEvent);
    }
  };
}

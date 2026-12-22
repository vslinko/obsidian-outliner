import { KeymapEventHandler, Plugin, Scope } from "obsidian";

import { MyEditor } from "../editor";
import { Feature } from "../features/Feature";

// Obsidian's command callbacks do not receive the triggering KeyboardEvent.
// Its hotkey dispatcher runs at window capture, before plugin DOM listeners.
// Isolate the one internal dependency here: Scope's ordered handler array.
interface ScopeWithHandlers extends Scope {
  keys: KeymapEventHandler[];
}

export class EditorCommandEvents implements Feature {
  private handler: KeymapEventHandler | null = null;
  private event: KeyboardEvent | null = null;

  constructor(private plugin: Plugin) {}

  async load() {
    const scope = this.plugin.app.scope as ScopeWithHandlers;
    if (!Array.isArray(scope.keys)) {
      throw new Error(
        "Unsupported Obsidian Scope: cannot observe command keys",
      );
    }
    this.handler = scope.register(null, null, this.observe);
    // Observe before the built-in hotkey dispatcher, including when a search
    // or suggestion scope delegates directly to app.scope rather than a view.
    const index = scope.keys.indexOf(this.handler);
    if (index < 0) {
      scope.unregister(this.handler);
      this.handler = null;
      throw new Error(
        "Unsupported Obsidian Scope: command observer not registered",
      );
    }
    scope.keys.splice(index, 1);
    scope.keys.unshift(this.handler);
  }

  async unload() {
    if (this.handler) this.handler.scope.unregister(this.handler);
    this.handler = null;
    this.event = null;
  }

  consume(editor: MyEditor): KeyboardEvent | null {
    const event = this.event;
    this.event = null;
    // dispatchEvent can finish before our cleanup microtask. Never replay a
    // previous key for a palette or programmatically executed command.
    return event?.eventPhase && editor.isEventFromEditor(event) ? event : null;
  }

  private observe = (event: KeyboardEvent) => {
    this.event = event;
    queueMicrotask(() => {
      if (this.event === event) this.event = null;
    });
    // A null/null scope handler returning undefined observes without consuming.
  };
}

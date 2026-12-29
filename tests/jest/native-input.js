/* eslint-disable @typescript-eslint/no-require-imports -- Jest's CDP client runs in Node and uses CommonJS. */
/* eslint-disable obsidianmd/prefer-window-timers -- Jest's CDP client runs in Node without an Obsidian window. */

const http = require("http"); // eslint-disable-line obsidianmd/no-nodejs-modules -- Jest's Node/CommonJS harness discovers isolated desktop CDP targets over HTTP.
const WebSocket = require("ws");

const TIMEOUT = 5000;

function targets() {
  return new Promise((resolve, reject) => {
    const request = http.get("http://127.0.0.1:9222/json/list", (response) => {
      let body = "";
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => {
        try {
          if (response.statusCode !== 200)
            throw new Error(`CDP HTTP ${response.statusCode}`);
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.setTimeout(TIMEOUT, () =>
      request.destroy(new Error("CDP discovery timed out")),
    );
    request.on("error", reject);
  });
}

class Connection {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.pending = new Map();
    this.contexts = new Set();
    this.id = 0;
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.ws.terminate();
        reject(new Error("CDP connection timed out"));
      }, TIMEOUT);
      this.ws.once("open", () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    this.ws.on("message", (raw) => {
      const message = JSON.parse(raw);
      if (message.method === "Runtime.executionContextCreated") {
        this.contexts.add(message.params.context.id);
      }
      const callback = this.pending.get(message.id);
      if (callback) {
        this.pending.delete(message.id);
        clearTimeout(callback.timer);
        if (message.error)
          callback.reject(new Error(JSON.stringify(message.error)));
        else callback.resolve(message.result);
      }
    });
    this.ws.on("close", () => {
      for (const callback of this.pending.values()) {
        clearTimeout(callback.timer);
        callback.reject(new Error("CDP target closed"));
      }
      this.pending.clear();
    });
  }

  async send(method, params = {}) {
    await this.ready;
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      contextId: this.contextId,
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails)
      throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }

  close() {
    this.ws.terminate();
  }
}

// No synthetic fallback: CDP must generate trusted Chromium mouse/keyboard
// events, including the browser's default action and focus handling.
module.exports = class NativeInput {
  constructor() {
    this.windows = new Map();
    this.held = null;
    this.editorOptions = null;
    this.zoomOptions = null;
  }

  async find(window) {
    const cached = this.windows.get(window);
    if (cached?.ws.readyState === WebSocket.OPEN) return cached;
    const pages = (await targets()).filter((target) => target.type === "page");
    for (const page of pages) {
      const connection = new Connection(page.webSocketDebuggerUrl);
      let matched = false;
      try {
        await connection.send("Runtime.enable");
        // Electron pop-outs normally have their own target; inspecting runtime
        // contexts also handles auxiliary windows exposed within a page target.
        for (const contextId of connection.contexts) {
          const result = await connection.send("Runtime.evaluate", {
            contextId,
            expression:
              "typeof document !== 'undefined' && document.documentElement.dataset.outlinerTestWindow",
            returnByValue: true,
          });
          if (result.result?.value === window) {
            connection.contextId = contextId;
            this.windows.set(window, connection);
            matched = true;
            return connection;
          }
        }
      } finally {
        if (!matched) connection.close();
      }
    }
    throw new Error(
      `No marked CDP Obsidian ${window} document (targets=${pages.length})`,
    );
  }

  async run(opts) {
    if (opts.action === "reset") {
      if (this.held) {
        const { connection, x, y } = this.held;
        this.held = null;
        if (connection.ws.readyState === WebSocket.OPEN) {
          await connection.send("Input.dispatchMouseEvent", {
            type: "mouseReleased",
            x,
            y,
            button: "left",
            buttons: 0,
            clickCount: 1,
          });
        }
      }
      // A closed pop-out must not leave a cached target for the next test.
      this.close();
      return;
    }
    if (opts.action === "editorRestore") {
      if (this.editorOptions) {
        await this.editorOptions.evaluate(`(() => {
          const plugin = window.ObsidianOutlinerPlugin;
          const values = plugin.nativeInputEditorOptions;
          if (!values) return;
          for (const [key, value] of Object.entries(values))
            plugin.app.vault.setConfig(key, value);
          plugin.app.workspace.updateOptions();
          delete plugin.nativeInputEditorOptions;
        })()`);
        this.editorOptions = null;
      }
      return;
    }
    if (opts.action === "zoomRestore") {
      if (!this.zoomOptions) return;
      await this.zoomOptions.evaluate(`(async () => {
        const plugin = window.ObsidianOutlinerPlugin;
        const app = plugin.app;
        const saved = plugin.nativeInputZoomOptions;
        try {
          try {
            const editor = app.workspace.getMostRecentLeaf()?.view.editor;
            if (editor) window.ObsidianZoomPlugin?.zoomOut(editor);
          } finally {
            await app.plugins.disablePlugin("obsidian-zoom");
          }
          if (window.ObsidianZoomPlugin || app.plugins.plugins["obsidian-zoom"])
            throw new Error("Zoom companion did not unload");
        } finally {
          if (saved) {
            for (const [key, value] of Object.entries(saved.folds))
              app.vault.setConfig(key, value);
            app.workspace.updateOptions();
            await saved.view.leaf.setViewState({ type: "markdown", state: saved.state });
            delete plugin.nativeInputZoomOptions;
          }
        }
      })()`);
      this.zoomOptions = null;
      return;
    }
    const connection = await this.find(opts.window || "main");
    if (opts.action === "zoomSetup") {
      if (opts.window && opts.window !== "main")
        throw new Error("Zoom fixture belongs to the main test window");
      if (this.zoomOptions) throw new Error("Zoom options already saved");
      // Save the connection before enable, so cleanup also covers partial load.
      this.zoomOptions = connection;
      await connection.evaluate(`(async () => {
        const plugin = window.ObsidianOutlinerPlugin;
        const app = plugin.app;
        const view = app.workspace.getMostRecentLeaf().view;
        plugin.nativeInputZoomOptions = {
          view, state: view.getState(),
          folds: Object.fromEntries(["foldHeading", "foldIndent"].map(
            key => [key, app.vault.getConfig(key)])),
        };
        app.vault.setConfig("foldHeading", true);
        app.vault.setConfig("foldIndent", true);
        app.workspace.updateOptions();
        await view.leaf.setViewState({
          type: "markdown", state: { ...view.getState(), mode: "source", source: false },
        });
        const manager = app.plugins;
        if (manager.plugins["obsidian-zoom"])
          throw new Error("Zoom companion unexpectedly enabled before test");
        if (manager.manifests["obsidian-zoom"]?.version !== "1.1.2")
          throw new Error("Pinned Zoom fixture was not discovered at startup");
        await manager.enablePlugin("obsidian-zoom");
        const zoom = window.ObsidianZoomPlugin;
        if (!zoom || manager.plugins["obsidian-zoom"] !== zoom ||
            !["getZoomRange", "zoomIn", "zoomOut"].every(key => typeof zoom[key] === "function"))
          throw new Error("Actual Zoom companion API did not finish loading");
        view.editor.focus();
      })()`);
      return;
    }
    if (opts.action === "zoomSnapshot") {
      // Never change mode/leaf state after zooming: that can clear real Zoom.
      return connection.evaluate(`(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const app = window.ObsidianOutlinerPlugin.app;
        const zoom = window.ObsidianZoomPlugin;
        const editor = app.workspace.getMostRecentLeaf().view.editor;
        const cm = editor.cm;
        const cursor = editor.getCursor();
        const offset = cm.state.doc.line(cursor.line + 1).from + cursor.ch;
        return {
          id: zoom.manifest.id, version: zoom.manifest.version,
          sameInstance: app.plugins.plugins["obsidian-zoom"] === zoom,
          range: zoom.getZoomRange(editor), cursor,
          useTab: app.vault.getConfig("useTab"),
          tabSize: app.vault.getConfig("tabSize"),
          vimMode: app.vault.getConfig("vimMode"),
          focused: editor.hasFocus(),
          livePreview: !!cm.dom.closest(".is-live-preview"),
          renderedText: cm.contentDOM.innerText,
          cursorRendered: cm.coordsAtPos(offset) !== null,
          renderedLines: Array.from(cm.contentDOM.querySelectorAll(".cm-line")).map(el => {
            const rect = el.getBoundingClientRect();
            return {
              line: cm.state.doc.lineAt(cm.posAtDOM(el, 0)).number - 1,
              text: el.textContent,
              bullets: el.querySelectorAll(".list-bullet").length,
              width: rect.width, height: rect.height,
              inViewport: rect.bottom > 0 && rect.top < innerHeight,
            };
          }),
        };
      })()`);
    }
    if (opts.action === "editorSetup") {
      // Fixed test fixture, not a general evaluation/configuration API. Use the
      // test-only bridge rather than exposing Obsidian internals in each suite.
      if (opts.window && opts.window !== "main")
        throw new Error("Editor options belong to the main test window");
      if (this.editorOptions) throw new Error("Editor options already saved");
      this.editorOptions = connection;
      await connection.evaluate(`(() => {
        const plugin = window.ObsidianOutlinerPlugin;
        const app = plugin.app;
        plugin.nativeInputEditorOptions = Object.fromEntries(
          ["vimMode", "useTab", "tabSize"].map(
            key => [key, app.vault.getConfig(key)]));
        app.vault.setConfig("vimMode", false);
        app.vault.setConfig("useTab", ${opts.useTab === true});
        app.vault.setConfig("tabSize", 4);
        app.workspace.updateOptions();
      })()`);
      return;
    }
    if (opts.action === "readingSnapshot") {
      return connection.evaluate(`(async () => {
        const app = window.ObsidianOutlinerPlugin.app;
        const view = app.workspace.getMostRecentLeaf()?.view;
        const initialState = view.getState();
        try {
          await view.leaf.setViewState({
            type: "markdown", state: { ...initialState, mode: "preview" },
          });
          // Reading view renders asynchronously after the mode switch.
          await new Promise(resolve => setTimeout(resolve, 800));
          const rendered = view.contentEl.querySelector(".markdown-preview-view");
          if (!rendered) throw new Error("Reading view not found");
          return {
            items: Array.from(rendered.querySelectorAll("li")).map(li => ({
              text: li.textContent,
              descendants: li.querySelectorAll("li").length,
            })),
          };
        } finally {
          await view.leaf.setViewState({ type: "markdown", state: initialState });
        }
      })()`);
    }
    if (opts.action === "editorSnapshot") {
      return connection.evaluate(`(() => {
        const app = window.ObsidianOutlinerPlugin.app;
        const editor = app.workspace.getMostRecentLeaf()?.view.editor;
        if (!editor) throw new Error("No active Markdown editor for native snapshot");
        return {
          focused: editor.hasFocus(),
          livePreview: !!editor.cm.dom.closest(".is-live-preview"),
          vimMode: app.vault.getConfig("vimMode"),
          useTab: app.vault.getConfig("useTab"),
          tabSize: app.vault.getConfig("tabSize"),
          // Observe the rendered DOM, not just document/fold model positions.
          renderedText: editor.cm.contentDOM.innerText,
        };
      })()`);
    }
    if (opts.action === "insertText") {
      await connection.send("Input.insertText", { text: opts.text });
      return;
    }
    if (opts.action === "keydown") {
      // CDP virtual key codes are protocol fields, not deprecated DOM
      // KeyboardEvent properties. Chromium constructs the trusted event.
      const parts = opts.keys.split("-");
      const code = parts.pop();
      const modifiers = parts.reduce((value, part) => {
        const flag = { alt: 1, ctrl: 2, cmd: 4, shift: 8 }[part.toLowerCase()];
        if (!flag) throw new Error(`Unknown key modifier ${part}`);
        return value | flag;
      }, 0);
      if (code !== "Escape" && code !== "KeyO")
        throw new Error(`Unsupported native test key ${code}`);
      const params = {
        code,
        key: code === "KeyO" ? (modifiers & 8 ? "O" : "o") : "Escape",
        modifiers,
        windowsVirtualKeyCode: code === "KeyO" ? 79 : 27,
        nativeVirtualKeyCode: code === "KeyO" ? 79 : 27,
      };
      await connection.send("Input.dispatchKeyEvent", {
        type: "rawKeyDown",
        ...params,
      });
      await connection.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        ...params,
      });
      return;
    }
    if (opts.action === "undo") {
      const modifiers = process.platform === "darwin" ? 4 : 2;
      for (const type of ["rawKeyDown", "keyUp"]) {
        await connection.send("Input.dispatchKeyEvent", {
          type,
          key: "z",
          code: "KeyZ",
          modifiers,
          windowsVirtualKeyCode: 90,
          nativeVirtualKeyCode: 90,
        });
      }
      return;
    }
    const key = {
      escape: "Escape",
      enter: "Enter",
      shiftEnter: "Enter",
      tab: "Tab",
      shiftTab: "Tab",
      arrowLeft: "ArrowLeft",
      arrowRight: "ArrowRight",
      arrowDown: "ArrowDown",
      arrowUp: "ArrowUp",
    }[opts.action];
    if (key) {
      const keyCode = {
        Escape: 27,
        Enter: 13,
        Tab: 9,
        ArrowLeft: 37,
        ArrowRight: 39,
        ArrowDown: 40,
        ArrowUp: 38,
      }[key];
      const enter = key === "Enter";
      const modifiers = ["shiftTab", "shiftEnter"].includes(opts.action)
        ? 8
        : 0;
      await connection.send("Input.dispatchKeyEvent", {
        type: enter ? "keyDown" : "rawKeyDown",
        key,
        code: key,
        modifiers,
        text: enter ? "\r" : undefined,
        unmodifiedText: enter ? "\r" : undefined,
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode,
      });
      await connection.send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key,
        code: key,
        modifiers,
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode,
      });
      return;
    }
    const { x, y } = opts;
    if (!Number.isFinite(x) || !Number.isFinite(y))
      throw new Error("Native input requires finite viewport coordinates");
    const type = {
      move: "mouseMoved",
      down: "mousePressed",
      up: "mouseReleased",
    }[opts.action];
    if (!type) throw new Error(`Unknown native input action ${opts.action}`);
    await connection.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: opts.action === "move" && !this.held ? "none" : "left",
      buttons:
        opts.action === "up"
          ? 0
          : opts.action === "down"
            ? 1
            : this.held
              ? 1
              : 0,
      clickCount: opts.action === "move" ? 0 : 1,
    });
    if (opts.action === "down") this.held = { connection, x, y };
    else if (opts.action === "up") this.held = null;
    else if (this.held) Object.assign(this.held, { x, y });
  }

  close() {
    for (const connection of this.windows.values()) connection.close();
    this.windows.clear();
  }
};

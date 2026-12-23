import { MarkdownView, TFile, WorkspaceLeaf } from "obsidian";

import { Compartment, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  WidgetType,
  keymap,
} from "@codemirror/view";

import ObsidianOutlinerPlugin from "./ObsidianOutlinerPlugin";
import { MyEditor, MyEditorPosition } from "./editor";
import { ReleaseNotesAnnouncement } from "./features/ReleaseNotesAnnouncement";
import { Root } from "./root";
import { Parser } from "./services/Parser";
import { Settings } from "./services/Settings";

// Keep access to private/undocumented APIs local to the test bridge.
interface TestAppInternals {
  commands: { executeCommandById(id: string): void };
}

interface TestEditorInternals {
  readonly view: EditorView;
}

interface TestCodeMirrorEditorInternals {
  readonly cm: EditorView;
}

type TestWindow = Window &
  Pick<
    typeof window,
    | "Event"
    | "KeyboardEvent"
    | "MouseEvent"
    | "MutationObserver"
    | "createFragment"
  >;

type TestPluginWindow = Window & {
  ObsidianOutlinerPlugin?: ObsidianOutlinerPluginWithTests;
};

type SettingValues = ReturnType<Settings["getValues"]>;
type SettingCommand = {
  [K in keyof SettingValues]: { k: K; v: SettingValues[K] };
}[keyof SettingValues];

interface TestSettingsInternals {
  set<K extends keyof SettingValues>(key: K, value: SettingValues[K]): void;
}

interface TestDragAndDropInternals {
  readonly contextsByDocument: ReadonlyMap<Document, unknown>;
  readonly preStart: { readonly document: Document } | null;
  readonly state: {
    readonly dropVariant: {
      readonly whereToMove: "after" | "before" | "inside";
    } | null;
    readonly context: { readonly document: Document };
    readonly root: Pick<Root, "getContentStart">;
    readonly editor: MyEditor;
  } | null;
  readonly parser: Pick<Parser, "parse">;
}

interface TestPluginInternals {
  readonly features: readonly { readonly contextsByDocument?: unknown }[];
}

const TEST_IMAGE_FIXTURE_NAME = "outliner-test-image-embed.png";
const TEST_IMAGE_FIXTURE_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAIAAAC2BqGFAAABG0lEQVR4nO3QQREAMAjAMPzrmUBcZA8aBb3OCzG/A65oNNJopNFIo5FGI41GGo00Gmk00mik0UijkUYjjUYajTQaaTTSaKTRSKORRiONRhqNNBppNNJopNFIo5FGI41GGo00Gmk00mik0UijkUYjjUYajTQaaTTSaKTRSKORRiONRhqNNBppNNJopNFIo5FGI41GGo00Gmk00mik0UijkUYjjUYajTQaaTTSaKTRSKORRiONRhqNNBppNNJopNFIo5FGI41GGo00Gmk00mik0UijkUYjjUYajTQaaTTSaKTRSKORRiONRhbKMq3r3fpJEQAAAABJRU5ErkJggg==";

const testKeyCodes = new Set([
  "Backspace",
  "Tab",
  "Enter",
  "Escape",
  "Home",
  "ArrowLeft",
  "ArrowUp",
  "ArrowRight",
  "ArrowDown",
  "Delete",
  "KeyA",
  "KeyO",
  "KeyZ",
]);

export default class ObsidianOutlinerPluginWithTests extends ObsidianOutlinerPlugin {
  private editor: MyEditor;
  private mainEditor: MyEditor | null = null;
  private mainLeaf: WorkspaceLeaf | null = null;
  private popoutLeaf: WorkspaceLeaf | null = null;
  // Keep the last document available for cleanup assertions after window-close.
  private popoutDocument: Document | null = null;
  private handleFixtures = new Map<EditorView, TestHandleFixture>();
  private imageFixture: TFile | null = null;
  private dropInvalidation: {
    source: MyEditor;
    leaf: WorkspaceLeaf;
    existingNotices: Set<Element>;
    notices: Map<Element, string>;
    errors: string[];
    removeListeners: (() => void)[];
  } | null = null;

  wait(time: number) {
    return new Promise((resolve) => window.setTimeout(resolve, time));
  }

  executeCommandById(id: string) {
    (this.app as unknown as TestAppInternals).commands.executeCommandById(id);
  }

  setSetting({ k, v }: SettingCommand) {
    (this.settings as unknown as TestSettingsInternals).set(k, v);
  }

  resetSettings() {
    this.settings.reset();
    this.settings.previousRelease = "999.999.999";
  }

  simulateKeydown(keys: string) {
    const init: KeyboardEventInit = {
      code: "",
      shiftKey: false,
      metaKey: false,
      altKey: false,
      ctrlKey: false,
      bubbles: true,
      cancelable: true,
    };

    for (const key of keys.split("-")) {
      switch (key.toLowerCase()) {
        case "cmd":
          init.metaKey = true;
          break;
        case "ctrl":
          init.ctrlKey = true;
          break;
        case "alt":
          init.altKey = true;
          break;
        case "shift":
          init.shiftKey = true;
          break;
        default:
          init.code = key;
          break;
      }
    }

    if (!testKeyCodes.has(init.code)) {
      throw new Error("Unknown key: " + init.code);
    }
    init.key = this.getKeyName(init.code, init.shiftKey);
    const view = (this.editor as unknown as TestEditorInternals).view;
    const win = view.dom.ownerDocument.defaultView as TestWindow;
    const event = new win.KeyboardEvent("keydown", init);
    this.editor.triggerOnKeyDown(event);
  }

  private getKeyName(code: string, shiftKey: boolean) {
    if (code.startsWith("Key")) {
      const key = code.slice(3);
      return shiftKey ? key : key.toLowerCase();
    }

    return code;
  }

  createReleaseNotesFixture() {
    return new ReleaseNotesAnnouncement(this, this.settings);
  }

  createCommandFallbackFixture() {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const compartment = new Compartment();
    const fixture = { view, compartment, calls: 0 };
    view.dispatch({
      effects: StateEffect.appendConfig.of(
        compartment.of(
          keymap.of([
            {
              key: "F6",
              run: (view) => {
                fixture.calls++;
                view.dispatch({ changes: { from: 0, insert: "fallback " } });
                return true;
              },
            },
          ]),
        ),
      ),
    });
    return fixture;
  }

  getNativeInputTarget(): { window: "main" | "popout" } {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const doc = view.dom.ownerDocument;
    const window = doc === document ? "main" : "popout";
    doc.documentElement.dataset.outlinerTestWindow = window;
    doc.defaultView.focus();
    view.focus();
    return { window };
  }

  async onload() {
    await super.onload();

    (window as TestPluginWindow).ObsidianOutlinerPlugin = this;

    if (process.env.TEST_PLATFORM) {
      const timer = window.setTimeout(() => {
        void this.connect().catch((error: unknown) => {
          console.error("Failed to connect Outliner test bridge", error);
        });
      }, 1000);
      this.register(() => window.clearTimeout(timer));
    }
  }

  onunload(): void {
    this.clearHandleFixtures();
    super.onunload();

    delete (window as TestPluginWindow).ObsidianOutlinerPlugin;
  }

  protected async prepareSettings() {
    await super.prepareSettings();

    if (process.env.TEST_PLATFORM) {
      this.resetSettings();
    }
  }

  async prepareForTests() {
    const filePath = `test.md`;
    let file = this.app.vault
      .getMarkdownFiles()
      .find((f) => f.path === filePath);
    if (!file) {
      file = await this.app.vault.create(filePath, "");
    }
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(file, { active: true });
    const deadline = Date.now() + 10000;
    do {
      const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (markdownView?.leaf === leaf && markdownView.file === file) {
        const view = (
          markdownView.editor as unknown as TestCodeMirrorEditorInternals
        )?.cm;
        if (view?.dom.isConnected) {
          this.editor = new MyEditor(markdownView.editor);
          this.getNativeInputTarget();
          return;
        }
      }
      await this.wait(50);
    } while (Date.now() < deadline);
    throw new Error(
      "Test Markdown editor did not become ready after opening test.md",
    );
  }

  async connect() {
    type RequestData = {
      applyState: State | string | string[];
      selectTestEditor: Parameters<
        ObsidianOutlinerPluginWithTests["selectTestEditor"]
      >[0];
      testHandle: TestHandleCommand;
      getNativeListTarget: Parameters<
        ObsidianOutlinerPluginWithTests["getNativeListTarget"]
      >[0];
      testImageEmbed: TestImageEmbedCommand;
      getListGuideSnapshot: Parameters<
        ObsidianOutlinerPluginWithTests["getListGuideSnapshot"]
      >[0];
      replaceFromDropInvalidationEditor: string;
      simulateKeydown: string;
      executeCommandById: string;
      drag: Parameters<ObsidianOutlinerPluginWithTests["drag"]>[0];
      move: Parameters<ObsidianOutlinerPluginWithTests["move"]>[0];
      setSetting: SettingCommand;
      parseState: string | string[];
    } & Record<
      | "getNativeInputTarget"
      | "openPopoutEditor"
      | "closePopoutEditor"
      | "getDragAndDropSnapshot"
      | "simulateWindowBlur"
      | "openDropInvalidationEditor"
      | "getDropInvalidationObservations"
      | "closeDropInvalidationEditor"
      | "drop"
      | "resetSettings"
      | "getCurrentState",
      unknown
    >;
    type Request = {
      [K in keyof RequestData]: { id: unknown; type: K; data: RequestData[K] };
    }[keyof RequestData];

    const ws = new WebSocket("ws://127.0.0.1:8080/");
    let closed = false;
    const close = () => {
      if (!closed) {
        closed = true;
        ws.close();
      }
    };
    // Register ownership before preparation can fail or the plugin can unload.
    this.register(close);
    try {
      await this.prepareForTests();
      if (closed) return;
      ws.send("ready");
    } catch (error) {
      close();
      throw error;
    }

    ws.addEventListener("message", (event) => {
      void handleMessage(event).catch((error: unknown) => {
        console.error("Failed to handle Outliner test request", error);
      });
    });
    const handleMessage = async (event: MessageEvent<string>) => {
      // The isolated Jest harness owns the wire format; this is a protocol
      // assertion, not additional runtime validation of incoming messages.
      const { id, type, data } = JSON.parse(event.data) as unknown as Request;

      let result: unknown;
      let error: string | undefined;

      try {
        switch (type) {
          case "applyState":
            await this.applyState(data);
            break;
          case "openPopoutEditor":
            result = await this.openPopoutEditor();
            break;
          case "closePopoutEditor":
            await this.closePopoutEditor();
            break;
          case "selectTestEditor":
            this.selectTestEditor(data);
            break;
          case "testHandle":
            result = await this.testHandle(data);
            break;
          case "getNativeListTarget":
            result = await this.getNativeListTarget(data);
            break;
          case "testImageEmbed":
            result = await this.testImageEmbed(data);
            break;
          case "getListGuideSnapshot":
            result = await this.getListGuideSnapshot(data);
            break;
          case "getDragAndDropSnapshot":
            result = await this.getDragAndDropSnapshot();
            break;
          case "simulateWindowBlur":
            this.simulateWindowBlur();
            break;
          case "openDropInvalidationEditor":
            result = await this.openDropInvalidationEditor();
            break;
          case "replaceFromDropInvalidationEditor":
            result = await this.replaceFromDropInvalidationEditor(data);
            break;
          case "getDropInvalidationObservations":
            result = await this.getDropInvalidationObservations();
            break;
          case "closeDropInvalidationEditor":
            this.closeDropInvalidationEditor();
            break;
          case "simulateKeydown":
            this.simulateKeydown(data);
            break;
          case "getNativeInputTarget":
            result = this.getNativeInputTarget();
            break;
          case "executeCommandById":
            this.executeCommandById(data);
            break;
          case "drag":
            this.drag(data);
            break;
          case "move":
            this.move(data);
            break;
          case "drop":
            this.drop();
            break;
          case "resetSettings":
            this.resetSettings();
            break;
          case "setSetting":
            this.setSetting(data);
            break;
          case "parseState":
            result = this.parseState(data);
            break;
          case "getCurrentState":
            result = this.getCurrentState();
            break;
        }
      } catch (e) {
        error = String(e);
      }

      ws.send(JSON.stringify({ id, data: result, error }));
    };
  }

  private async openPopoutEditor() {
    if (this.popoutLeaf) {
      throw new Error("A test pop-out is already open");
    }

    const mainView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mainView?.file) {
      throw new Error("No active Markdown file to open in a pop-out");
    }

    this.mainEditor = this.editor;
    this.mainLeaf = mainView.leaf;
    // A separate file avoids two editors synchronizing the same document
    // while applyState resets its text and selections.
    const filePath = "popout-test.md";
    let file = this.app.vault
      .getMarkdownFiles()
      .find((f) => f.path === filePath);
    if (!file) {
      file = await this.app.vault.create(filePath, "");
    }
    this.popoutLeaf = this.app.workspace.getLeaf("window");
    await this.popoutLeaf.openFile(file, { active: true });

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const markdownView = this.popoutLeaf.view as MarkdownView;
      const view = (
        markdownView.editor as unknown as TestCodeMirrorEditorInternals
      )?.cm;
      if (
        view?.dom.isConnected &&
        view.dom.ownerDocument !== document &&
        view.dom.getBoundingClientRect().width > 0
      ) {
        this.editor = new MyEditor(markdownView.editor);
        this.popoutDocument = view.dom.ownerDocument;
        view.focus();
        return true;
      }
      await this.wait(50);
    }
    throw new Error(
      "Pop-out editor did not become ready in a separate document",
    );
  }

  private async closePopoutEditor() {
    if (!this.popoutLeaf) {
      return;
    }

    const win = this.popoutLeaf.getContainer().win;
    const view: EditorView = (
      (this.popoutLeaf.view as MarkdownView)
        .editor as unknown as TestCodeMirrorEditorInternals
    ).cm;
    this.handleFixtures.get(view)?.clear();
    this.handleFixtures.delete(view);
    this.popoutLeaf.detach();
    this.popoutLeaf = null;
    this.editor = this.mainEditor;
    this.mainEditor = null;
    this.app.workspace.setActiveLeaf(this.mainLeaf, { focus: true });
    this.mainLeaf = null;

    const deadline = Date.now() + 5000;
    while (!win.closed && Date.now() < deadline) {
      await this.wait(50);
    }
    if (!win.closed) {
      throw new Error("Test pop-out did not close");
    }
  }

  private selectTestEditor(opts: {
    window: "main" | "popout";
    focus?: boolean;
  }) {
    if (opts.window === "popout") {
      if (!this.popoutLeaf) {
        throw new Error("No test pop-out is open");
      }
      this.editor = new MyEditor((this.popoutLeaf.view as MarkdownView).editor);
    } else if (this.mainEditor) {
      this.editor = this.mainEditor;
    }

    // Ownership tests must be able to change only the bridge reference:
    // focusing another window would itself cancel the source drag on blur.
    if (opts.focus !== false) {
      const leaf = opts.window === "popout" ? this.popoutLeaf : this.mainLeaf;
      if (leaf) {
        this.app.workspace.setActiveLeaf(leaf, { focus: true });
      }
      (this.editor as unknown as TestEditorInternals).view.focus();
    }
  }

  private getDragAndDropFeature() {
    // Read-only introspection is deliberately confined to the test bridge.
    const feature = (this as unknown as TestPluginInternals).features.find(
      (candidate) => candidate.contextsByDocument instanceof Map,
    );
    if (!feature) {
      throw new Error("Drag-and-drop feature not loaded");
    }
    return feature as unknown as TestDragAndDropInternals;
  }

  private async openDropInvalidationEditor() {
    if (this.dropInvalidation) {
      throw new Error("A drop-invalidation editor is already open");
    }
    const sourceView = (this.editor as unknown as TestEditorInternals).view;
    let sourceLeaf: WorkspaceLeaf | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (
        (
          (leaf.view as MarkdownView)
            .editor as unknown as TestCodeMirrorEditorInternals
        )?.cm === sourceView
      ) {
        sourceLeaf = leaf;
      }
    });
    const file = (sourceLeaf?.view as MarkdownView)?.file;
    if (!file) {
      throw new Error("No source Markdown file for drop invalidation");
    }

    // Open the same file BEFORE dragging. Later edits must not focus this leaf
    // or switch windows, since blur would cancel the gesture before mouseup.
    this.app.workspace.setActiveLeaf(sourceLeaf, { focus: true });
    const leaf = this.app.workspace.getLeaf("split");
    const documents: Document[] = Array.from(
      this.getDragAndDropFeature().contextsByDocument.keys(),
    );
    const session = (this.dropInvalidation = {
      source: this.editor,
      leaf,
      existingNotices: new Set<Element>(),
      notices: new Map<Element, string>(),
      errors: [] as string[],
      removeListeners: [] as (() => void)[],
    });
    await leaf.openFile(file, { active: false });
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const secondaryView: EditorView | undefined = (
        (leaf.view as MarkdownView)
          .editor as unknown as TestCodeMirrorEditorInternals
      )?.cm;
      if (
        secondaryView?.dom.isConnected &&
        secondaryView !== sourceView &&
        secondaryView.dom.getBoundingClientRect().width > 0
      ) {
        this.app.workspace.setActiveLeaf(sourceLeaf, { focus: true });
        sourceView.focus();
        await this.wait(100);
        for (const doc of documents) {
          for (const notice of Array.from(doc.querySelectorAll(".notice"))) {
            session.existingNotices.add(notice);
          }
          const win = doc.defaultView;
          // Notices expire, so keep their history through the recovery gesture.
          const observer = new (win as TestWindow).MutationObserver(() => {
            for (const notice of Array.from(doc.querySelectorAll(".notice"))) {
              const text = notice.textContent.trim();
              if (!session.existingNotices.has(notice) && text) {
                session.notices.set(notice, text);
              }
            }
          });
          observer.observe(doc.body, {
            childList: true,
            subtree: true,
            characterData: true,
          });
          session.removeListeners.push(() => observer.disconnect());
          // dispatchEvent does NOT throw exceptions from DOM event listeners.
          // Listen on the owning windows instead of trusting the RPC response.
          const onError = (event: ErrorEvent) => {
            // Chromium reports deferred ResizeObserver delivery as an error
            // event without an exception. It is not a failed DnD handler.
            if (
              event.error == null &&
              event.message ===
                "ResizeObserver loop completed with undelivered notifications."
            ) {
              return;
            }
            session.errors.push(event.error?.stack || event.message);
          };
          const onRejection = (event: PromiseRejectionEvent) => {
            session.errors.push(String(event.reason?.stack || event.reason));
          };
          win.addEventListener("error", onError);
          win.addEventListener("unhandledrejection", onRejection);
          session.removeListeners.push(() => {
            win.removeEventListener("error", onError);
            win.removeEventListener("unhandledrejection", onRejection);
          });
        }
        return true;
      }
      await this.wait(50);
    }
    throw new Error("The second editor of the source file did not render");
  }

  private async replaceFromDropInvalidationEditor(value: string) {
    const session = this.dropInvalidation;
    const feature = this.getDragAndDropFeature();
    const state = feature.state;
    if (!session || !state?.dropVariant) {
      throw new Error("Expected an active drag with a selected destination");
    }
    const rootStart = state.root.getContentStart();
    const secondary = new MyEditor((session.leaf.view as MarkdownView).editor);
    secondary.setValue(value);
    const deadline = Date.now() + 5000;
    while (session.source.getValue() !== value && Date.now() < deadline) {
      await this.wait(20);
    }
    if (session.source.getValue() !== value) {
      throw new Error(
        "The source editor did not synchronize the external edit",
      );
    }
    if (feature.state !== state) {
      throw new Error("The gesture was cancelled before the drop");
    }
    // Use precisely the editor and position that applyChanges will reparse.
    return {
      value: session.source.getValue(),
      rootStart,
      parsed: feature.parser.parse(state.editor, rootStart) !== null,
    };
  }

  private async getDropInvalidationObservations() {
    await this.wait(20);
    const session = this.dropInvalidation;
    if (!session) {
      throw new Error("No drop-invalidation observation is active");
    }
    return {
      errors: [...session.errors],
      notices: Array.from(session.notices.values()),
    };
  }

  private closeDropInvalidationEditor() {
    const session = this.dropInvalidation;
    this.dropInvalidation = null;
    if (session) {
      try {
        for (const remove of session.removeListeners) {
          remove();
        }
      } finally {
        session.leaf.detach();
      }
    }
  }

  private async getDragAndDropSnapshot(): Promise<DragAndDropSnapshot> {
    // Let CodeMirror render decoration changes before observing the DOM.
    await this.wait(20);
    const feature = this.getDragAndDropFeature();
    const mainView = (
      (this.mainEditor || this.editor) as unknown as TestEditorInternals
    ).view;
    const mainDocument = mainView.dom.ownerDocument;
    const nameOf = (doc: Document): "main" | "popout" =>
      doc === mainDocument ? "main" : "popout";
    const documents = [mainDocument];
    if (this.popoutDocument && this.popoutDocument !== mainDocument) {
      documents.push(this.popoutDocument);
    }
    return {
      active: !!feature.state,
      pending: !!feature.preStart,
      destinationSelected: !!feature.state?.dropVariant,
      source: feature.state ? nameOf(feature.state.context.document) : null,
      contextCount: feature.contextsByDocument.size,
      distinctDocuments:
        !!this.popoutLeaf && this.popoutDocument !== mainDocument,
      documents: documents.map((doc) => ({
        window: nameOf(doc),
        registered: feature.contextsByDocument.has(doc),
        enabled: doc.body.classList.contains("outliner-plugin-dnd"),
        dragging: doc.body.classList.contains("outliner-plugin-dragging"),
        dropZones: doc.querySelectorAll(".outliner-plugin-drop-zone").length,
        visibleDropZones: Array.from(
          doc.querySelectorAll<HTMLElement>(".outliner-plugin-drop-zone"),
        ).filter((zone) => zone.style.display !== "none").length,
        draggingLines: doc.querySelectorAll(".outliner-plugin-dragging-line")
          .length,
        droppingLines: doc.querySelectorAll(".outliner-plugin-dropping-line")
          .length,
      })),
    };
  }

  private clearHandleFixtures() {
    for (const fixture of this.handleFixtures.values()) {
      fixture.clear();
    }
    this.handleFixtures.clear();
  }

  private async testHandle(opts: TestHandleCommand) {
    if (opts.action === "clear") {
      this.clearHandleFixtures();
      return;
    }
    const view = (this.editor as unknown as TestEditorInternals).view;
    if (opts.action === "install") {
      this.handleFixtures.get(view)?.clear();
      const mainView = (
        (this.mainEditor || this.editor) as unknown as TestEditorInternals
      ).view;
      view.dom.ownerDocument.documentElement.dataset.outlinerTestWindow =
        view.dom.ownerDocument === mainView.dom.ownerDocument
          ? "main"
          : "popout";
      this.handleFixtures.set(view, new TestHandleFixture(view, opts));
    }
    const fixture = this.handleFixtures.get(view);
    if (!fixture) {
      throw new Error("No handle fixture in selected editor");
    }
    if (opts.action === "programmaticClick") {
      fixture.handle().click();
    } else if (opts.action === "focus") {
      fixture.focusControl();
    }
    await this.wait(30);
    return fixture.snapshot();
  }

  private async getNativeListTarget(opts: {
    line: number;
    kind: "fold" | "bullet";
  }) {
    await this.wait(50);
    const view = (this.editor as unknown as TestEditorInternals).view;
    const doc = view.dom.ownerDocument;
    doc.documentElement.dataset.outlinerTestWindow = "main";
    const node = view.domAtPos(view.state.doc.line(opts.line + 1).from).node;
    const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
    const selector =
      opts.kind === "fold" ? ".cm-fold-indicator svg" : ".cm-formatting-list";
    const target = el.closest(".cm-line")?.querySelector(selector);
    if (!target) throw new Error(`No rendered native ${opts.kind} target`);
    const rect = target.getBoundingClientRect();
    const point = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    const hit = doc.elementFromPoint(point.x, point.y);
    return {
      point,
      hit: hit?.outerHTML.slice(0, 500),
      matches: !!hit && (hit === target || target.contains(hit)),
      livePreview: !!view.dom.closest(".is-live-preview"),
    };
  }

  private readImageEmbedSnapshot(
    view: EditorView,
    img: HTMLImageElement | null,
  ): TestImageEmbedSnapshot {
    const rect = img?.getBoundingClientRect();
    const point =
      rect && rect.width > 0 && rect.height > 0
        ? {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          }
        : null;
    return {
      point,
      selected: this.editor.isImageEmbedSelected(),
      modImageSelected: Boolean(
        view.dom.parentElement?.classList.contains("mod-image-selected"),
      ),
      embedSelected: Boolean(
        view.contentDOM.querySelector(".image-embed.is-selected"),
      ),
      revealTooltip: Boolean(
        view.dom.querySelector(".cm-image-reveal-tooltip"),
      ),
    };
  }

  private async testImageEmbed(
    opts: TestImageEmbedCommand,
  ): Promise<TestImageEmbedSnapshot> {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const doc = view.dom.ownerDocument;
    doc.documentElement.dataset.outlinerTestWindow = "main";

    if (opts.action === "create") {
      if (this.app.vault.getAbstractFileByPath(TEST_IMAGE_FIXTURE_NAME)) {
        throw new Error(
          `Image embed test fixture already exists: ${TEST_IMAGE_FIXTURE_NAME}`,
        );
      }
      const binary = window.atob(TEST_IMAGE_FIXTURE_BASE64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      this.imageFixture = await this.app.vault.createBinary(
        TEST_IMAGE_FIXTURE_NAME,
        bytes.buffer,
      );
      return this.readImageEmbedSnapshot(view, null);
    }

    if (opts.action === "cleanup") {
      const fixture = this.imageFixture;
      if (fixture && this.app.vault.getFileByPath(fixture.path) === fixture) {
        await this.app.fileManager.trashFile(fixture);
      }
      this.imageFixture = null;
      return this.readImageEmbedSnapshot(view, null);
    }

    if (opts.action === "target") {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const img =
          view.contentDOM.querySelector<HTMLImageElement>(".image-embed img");
        if (img && img.complete) {
          const rect = img.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            const hit = doc.elementFromPoint(x, y);
            if (hit === img || img.contains(hit)) {
              return this.readImageEmbedSnapshot(view, img);
            }
          }
        }
        await this.wait(50);
      }
      throw new Error("Rendered image embed did not appear");
    }

    await this.wait(50);
    const img =
      view.contentDOM.querySelector<HTMLImageElement>(".image-embed img");
    return this.readImageEmbedSnapshot(view, img);
  }

  private async getListGuideSnapshot(opts: { source: boolean }) {
    const markdown = this.app.workspace.getActiveViewOfType(MarkdownView);
    await markdown.leaf.setViewState({
      type: "markdown",
      state: { ...markdown.getState(), mode: "source", source: opts.source },
    });
    this.editor = new MyEditor(markdown.editor);
    // The body-class setting is synchronized once per second.
    const view = (this.editor as unknown as TestEditorInternals).view;
    const doc = view.dom.ownerDocument;
    const win = doc.defaultView;
    const deadline = Date.now() + 1500;
    while (
      doc.body.classList.contains("outliner-plugin-vertical-lines") !==
        this.settings.verticalLines &&
      Date.now() < deadline
    ) {
      await this.wait(20);
    }
    await this.wait(100);
    return {
      livePreview: !!view.dom.closest(".is-live-preview"),
      enabled: doc.body.classList.contains("outliner-plugin-vertical-lines"),
      lines: Array.from(view.contentDOM.querySelectorAll(".cm-line")).map(
        (line) => ({
          text: line.textContent,
          rect: line.getBoundingClientRect().toJSON(),
          bullets: Array.from(line.querySelectorAll(".list-bullet")).map(
            (bullet) => {
              const style = win.getComputedStyle(bullet, "::after");
              return {
                rect: bullet.getBoundingClientRect().toJSON(),
                content: style.content,
                left: style.left,
                width: style.width,
                backgroundColor: style.backgroundColor,
                transform: style.transform,
              };
            },
          ),
          nativeGuides: Array.from(line.querySelectorAll(".cm-indent")).map(
            (indent) => {
              const style = win.getComputedStyle(indent, "::before");
              return {
                content: style.content,
                borderWidth: style.borderInlineEndWidth,
                borderStyle: style.borderInlineEndStyle,
                borderColor: style.borderInlineEndColor,
                width: style.width,
                height: style.height,
              };
            },
          ),
        }),
      ),
      outlinerGuides: Array.from(
        view.dom.querySelectorAll(".outliner-plugin-list-line"),
      )
        .filter((line) => {
          const rect = line.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((line) => {
          const style = win.getComputedStyle(line);
          return {
            ...line.getBoundingClientRect().toJSON(),
            backgroundImage: style.backgroundImage,
            backgroundPositionX: style.backgroundPositionX,
          };
        }),
    };
  }

  private simulateWindowBlur() {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const win = view.dom.ownerDocument.defaultView as TestWindow;
    win.dispatchEvent(new win.Event("blur"));
  }

  private drag(opts: { from: { line: number; ch: number } }) {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const coords = view.coordsAtPos(this.editor.posToOffset(opts.from));
    const x = coords.left;
    const y = coords.top;
    const win = view.dom.ownerDocument.defaultView as TestWindow;
    const e = new win.MouseEvent("mousedown", {
      screenX: x,
      screenY: y,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: 1,
      bubbles: true,
      cancelable: true,
    });
    const { node } = view.domAtPos(this.editor.posToOffset(opts.from));
    let el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
    while (!el.classList.contains("cm-line")) {
      el = el.parentElement;
    }
    el =
      el.querySelector(".cm-formatting-list") ||
      el.querySelector(".cm-fold-indicator");
    this.dispatchMouseEvent(el, e);
  }

  private move(opts: {
    to: { line: number; ch: number };
    offsetX: number;
    offsetY: number;
    buttons?: number;
  }) {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const coords = view.coordsAtPos(this.editor.posToOffset(opts.to));
    const x = coords.left + opts.offsetX;
    const y = coords.top + opts.offsetY;
    const doc = view.dom.ownerDocument;
    const win = doc.defaultView as TestWindow;
    const e = new win.MouseEvent("mousemove", {
      screenX: x,
      screenY: y,
      clientX: x,
      clientY: y,
      buttons: opts.buttons ?? 1,
      bubbles: true,
      cancelable: true,
    });
    const target = doc.elementFromPoint(x, y) || view.contentDOM;
    this.dispatchMouseEvent(target, e);
  }

  private drop() {
    const view = (this.editor as unknown as TestEditorInternals).view;
    const win = view.dom.ownerDocument.defaultView as TestWindow;
    const e = new win.MouseEvent("mouseup", {
      button: 0,
      buttons: 0,
      bubbles: true,
      cancelable: true,
    });
    this.dispatchMouseEvent(view.contentDOM, e);
  }

  private dispatchMouseEvent(target: Element, event: MouseEvent) {
    // Listener exceptions go to the callback's realm, not necessarily the
    // target's window: pop-out DnD handlers are created in the plugin window.
    const windows = new Set([window, target.ownerDocument.defaultView]);
    let error: string | null = null;
    const onError = (event: ErrorEvent) => {
      error = event.message || String(event.error);
    };
    for (const win of windows) {
      win.addEventListener("error", onError);
    }
    try {
      target.dispatchEvent(event);
    } finally {
      for (const win of windows) {
        win.removeEventListener("error", onError);
      }
    }
    if (error !== null) {
      throw new Error(error);
    }
  }

  async applyState(state: string[]): Promise<void>;
  async applyState(state: string): Promise<void>;
  async applyState(state: State): Promise<void>;
  async applyState(state: State | string | string[]): Promise<void>;
  async applyState(state: State | string | string[]) {
    if (typeof state === "string") {
      state = state.split("\n");
    }
    if (Array.isArray(state)) {
      state = this.parseState(state);
    }

    this.editor.setValue("");
    this.editor.setValue(state.value);
    this.editor.setSelections(state.selections);

    // TODO: recursive bottom-top folding, because it's impossible to fold inside already folded range
    for (const l of state.folds) {
      this.editor.fold(l);
    }

    await this.wait(10);
  }

  getCurrentState(): State {
    return {
      folds: this.editor.getAllFoldedLines(),
      selections: this.editor.listSelections().map((range) => ({
        anchor: {
          line: range.anchor.line,
          ch: range.anchor.ch,
        },
        head: {
          line: range.head.line,
          ch: range.head.ch,
        },
      })),
      value: this.editor.getValue(),
    };
  }

  parseState(content: string[]): State;
  parseState(content: string): State;
  parseState(content: string | string[]): State;
  parseState(content: string | string[]): State {
    if (typeof content === "string") {
      content = content.split("\n");
    }

    const acc = content.reduce<{
      anchor: MyEditorPosition | null;
      head: MyEditorPosition | null;
      lines: string[];
      folds: number[];
    }>(
      (acc, line, lineNo) => {
        if (line.includes("#folded")) {
          line = line.replace("#folded", "").trimEnd();
          acc.folds.push(lineNo);
        }

        if (!acc.anchor) {
          const dashIndex = line.indexOf("|");
          if (dashIndex >= 0) {
            acc.anchor = {
              line: lineNo,
              ch: dashIndex,
            };
            line = line.substring(0, dashIndex) + line.substring(dashIndex + 1);
          }
        }

        if (!acc.head) {
          const dashIndex = line.indexOf("|");
          if (dashIndex >= 0) {
            acc.head = {
              line: lineNo,
              ch: dashIndex,
            };
            line = line.substring(0, dashIndex) + line.substring(dashIndex + 1);
          }
        }

        acc.lines.push(line);

        return acc;
      },
      {
        anchor: null,
        head: null,
        lines: [],
        folds: [],
      },
    );
    if (!acc.anchor) {
      acc.anchor = { line: 0, ch: 0 };
    }
    if (!acc.head) {
      acc.head = { ...acc.anchor };
    }

    return {
      folds: acc.folds,
      selections: [{ anchor: acc.anchor, head: acc.head }],
      value: acc.lines.join("\n"),
    };
  }

  async setPreviousRelease(previousRelease: string | null = null) {
    this.settings.previousRelease = previousRelease;
    await this.settings.save();
  }
}

// A real replacement widget: neither it nor its nested icon uses Obsidian's
// recognized bullet classes. Keep all decorations/listeners scoped to this
// fixture; reconfiguration removes the field rather than leaking test state.
class TestHandleFixture {
  private compartment = new Compartment();
  private clicks = 0;
  private events: TestHandleEvent[] = [];
  private trace: string[] = [];
  private downTarget: Element | null = null;
  private control: HTMLButtonElement | null = null;
  private doc: Document;
  private checkbox: HTMLInputElement | null = null;

  constructor(
    private view: EditorView,
    opts: TestHandleCommand,
  ) {
    this.doc = view.dom.ownerDocument;
    const line = view.state.doc.line((opts.line ?? 0) + 1);
    if (opts.kind === "checkbox") {
      const lineDOM = view.domAtPos(line.from).node;
      const el =
        lineDOM.nodeType === 1 ? (lineDOM as Element) : lineDOM.parentElement;
      this.checkbox = el
        .closest(".cm-line")
        ?.querySelector("input[type=checkbox]");
      if (!this.checkbox) {
        throw new Error("No rendered native checkbox on fixture line");
      }
      this.checkbox.addEventListener("click", this.onClick);
    } else {
      const marker = /^(\s*)[-*+] /.exec(line.text);
      if (!marker) {
        throw new Error("Fixture requires a list marker");
      }
      const from = line.from + marker[1].length;
      const onClick = this.onClick;
      const trace = this.trace;
      // A status icon is a span, not a native button. Keep the widget DOM
      // stable across DnD line-decoration updates: remounting the mousedown
      // target makes Chromium cancel its click before Outliner can handle it.
      class HandleWidget extends WidgetType {
        private dom: HTMLSpanElement | null = null;
        eq(other: WidgetType): boolean {
          return other === this;
        }
        updateDOM(dom: HTMLElement) {
          trace.push(`widget:updateDOM:same=${dom === this.dom}`);
          return dom === this.dom;
        }
        toDOM(view: EditorView) {
          trace.push(`widget:toDOM:cached=${!!this.dom}`);
          if (this.dom) return this.dom;
          const win = view.dom.ownerDocument.win as TestWindow;
          const button = win
            .createFragment()
            .createSpan({ cls: "outliner-test-handle" });
          this.dom = button;
          button.dataset.outlinerTestHandle = "true";
          if (opts.attribute !== false) {
            button.setAttribute("data-outliner-drag-handle", "");
          }
          const icon = button.createSpan({ cls: "outliner-test-icon" });
          icon.dataset.outlinerTestIcon = "true";
          icon.textContent = "•";
          button.addEventListener("click", onClick);
          button.addEventListener("mouseup", (event) =>
            event.stopPropagation(),
          );
          return button;
        }
        ignoreEvent() {
          return true;
        }
        destroy() {
          trace.push("widget:destroy");
        }
      }
      const decoration = Decoration.replace({
        widget: new HandleWidget(),
      }).range(from, from + 2);
      const field = StateField.define<DecorationSet>({
        create: () => Decoration.set([decoration]),
        update: (value, tr) => value.map(tr.changes),
        provide: (field) => EditorView.decorations.from(field),
      });
      view.dispatch({
        effects: StateEffect.appendConfig.of(this.compartment.of(field)),
      });
    }
    // Window capture observes the browser-generated click even if DnD stops
    // it at document capture before the widget/default checkbox action.
    for (const type of ["mousedown", "mouseup", "click", "keydown", "keyup"]) {
      this.doc.defaultView.addEventListener(type, this.observe, true);
    }
  }

  private onClick = () => {
    this.clicks++;
  };

  private observe = (event: MouseEvent) => {
    const target = event.target as Element;
    const inHandle =
      target === this.checkbox ||
      target === this.control ||
      !!target.closest?.("[data-outliner-test-handle]");
    if (event.type === "mousedown") this.downTarget = target;
    this.trace.push(
      `${event.type}:${target.tagName}.${target.className};handle=${inHandle};downConnected=${this.downTarget?.isConnected};key=${(event as unknown as KeyboardEvent).key || ""}`,
    );
    if (inHandle) {
      this.events.push({
        type: event.type,
        trusted: event.isTrusted,
        detail: event.detail,
        button: event.button,
      });
    }
  };

  focusControl() {
    if (!this.control) {
      this.control = this.doc.body.createEl("button", {
        cls: "outliner-test-action",
      });
      this.control.type = "button";
      this.control.textContent = "Test action";
      this.control.addEventListener("click", this.onClick);
    }
    this.control.focus();
  }

  handle(): HTMLElement {
    const handle =
      this.checkbox ||
      this.view.dom.querySelector<HTMLElement>("[data-outliner-test-handle]");
    if (!handle?.isConnected) {
      throw new Error("Fixture handle no longer rendered");
    }
    return handle;
  }

  snapshot(): TestHandleSnapshot {
    const handle =
      this.checkbox ||
      this.view.dom.querySelector<HTMLElement>("[data-outliner-test-handle]");
    const point = (el: Element, corner = false) => {
      const rect = el.getBoundingClientRect();
      return {
        x: rect.left + (corner ? 3 : rect.width / 2),
        y: rect.top + rect.height / 2,
      };
    };
    const top = this.view.coordsAtPos(0);
    return {
      clicks: this.clicks,
      events: this.events.slice(),
      handle: handle?.isConnected ? point(handle, !this.checkbox) : null,
      nested: handle?.querySelector("[data-outliner-test-icon]")
        ? point(handle.querySelector("[data-outliner-test-icon]"))
        : null,
      top: { x: top.left + 10, y: top.top - 10 },
      nativeBulletAncestor: !!handle?.closest(
        ".cm-formatting-list, .cm-fold-indicator",
      ),
      checked: this.checkbox?.checked ?? null,
      focused: this.doc.activeElement === (this.control || handle),
      activeElement: `${this.doc.activeElement?.tagName}.${this.doc.activeElement?.className}`,
      hitHandle: handle?.isConnected
        ? this.doc
            .elementFromPoint(
              point(handle, !this.checkbox).x,
              point(handle, !this.checkbox).y,
            )
            ?.outerHTML.slice(0, 300)
        : null,
      value: this.view.state.doc.toString(),
      trace: this.trace.slice(),
    };
  }

  clear() {
    for (const type of ["mousedown", "mouseup", "click", "keydown", "keyup"]) {
      this.doc.defaultView.removeEventListener(type, this.observe, true);
    }
    this.control?.remove();
    this.checkbox?.removeEventListener("click", this.onClick);
    if (!this.checkbox) {
      this.view.dispatch({ effects: this.compartment.reconfigure([]) });
    }
  }
}

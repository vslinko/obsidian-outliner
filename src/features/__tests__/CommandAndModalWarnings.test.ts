import { Command, Component, Modal, Plugin } from "obsidian";

import { ObsidianSettings } from "../../services/ObsidianSettings";
import { OperationPerformer } from "../../services/OperationPerformer";
import { Settings } from "../../services/Settings";
import { ListsFoldingCommands } from "../ListsFoldingCommands";
import { ListsMovementCommands } from "../ListsMovementCommands";
import { ReleaseNotesAnnouncement } from "../ReleaseNotesAnnouncement";
import { SystemInfo } from "../SystemInfo";

const mockOpen = jest.fn<void, [Modal]>();
const mockClose = jest.fn();
const mockComponentLoad = jest.fn<void, [Component]>();
const mockComponentUnload = jest.fn<void, [Component]>();
const mockRender = jest.fn<Promise<void>, unknown[]>().mockResolvedValue();
const mockTextarea = {
  value: "",
  readOnly: false,
  spellcheck: true,
  focus: jest.fn(),
  select: jest.fn(),
};
const mockLabel = { createEl: jest.fn(() => mockTextarea) };
const mockCreateEl = jest.fn(() => mockLabel);

jest.mock(
  "obsidian",
  () => ({
    Component: class {
      load() {
        mockComponentLoad(this as unknown as Component);
      }
      unload() {
        mockComponentUnload(this as unknown as Component);
      }
    },
    Modal: class {
      titleEl = { setText: jest.fn() };
      contentEl = { createEl: mockCreateEl };
      app: object;
      constructor(app: object) {
        this.app = app;
      }
      onOpen() {}
      onClose() {}
      open() {
        mockOpen(this as unknown as Modal);
        this.onOpen();
      }
      close() {
        mockClose();
        this.onClose();
      }
    },
    MarkdownRenderer: {
      render: (...args: unknown[]) => mockRender(...args),
    },
    Notice: jest.fn(),
  }),
  { virtual: true },
);

function setup() {
  const addCommand = jest.fn<void, [Command]>();
  const plugin = {
    app: {
      internalPlugins: { config: {} },
      isMobile: false,
      plugins: {
        enabledPlugins: new Set(["obsidian-outliner"]),
        manifests: {},
      },
      vault: { config: {} },
    },
    addCommand,
  } as unknown as Plugin;
  const save = jest.fn<Promise<void>, []>().mockResolvedValue();
  const settings = {
    getValues: () => ({ debug: false }),
    previousRelease: null,
    save,
  } as unknown as Settings;
  return { plugin, addCommand, settings, save };
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("command registration and modal async boundaries", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRender.mockResolvedValue();
    Object.assign(globalThis, {
      CHANGELOG_MD: "# 4.12.4\n\nRelease notes\n",
      PLUGIN_VERSION: "4.12.4",
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, "CHANGELOG_MD");
    Reflect.deleteProperty(globalThis, "PLUGIN_VERSION");
  });

  test("retains movement and folding hotkeys without assigning indent, outdent or system info hotkeys", async () => {
    const { plugin, addCommand, settings } = setup();
    await new ListsFoldingCommands(plugin, {} as ObsidianSettings).load();
    await new ListsMovementCommands(
      plugin,
      {} as ObsidianSettings,
      {} as OperationPerformer,
    ).load();
    await new SystemInfo(plugin, settings).load();
    const commands = addCommand.mock.calls.map(([command]) => command);
    expect(commands.map(({ id }) => id)).toEqual([
      "fold",
      "unfold",
      "move-list-item-up",
      "move-list-item-down",
      "indent-list",
      "outdent-list",
      "system-info",
    ]);
    expect(commands.slice(0, 4).map(({ hotkeys }) => hotkeys)).toEqual([
      [{ modifiers: ["Mod"], key: "ArrowUp" }],
      [{ modifiers: ["Mod"], key: "ArrowDown" }],
      [{ modifiers: ["Mod", "Shift"], key: "ArrowUp" }],
      [{ modifiers: ["Mod", "Shift"], key: "ArrowDown" }],
    ]);
    for (const command of commands.slice(4)) {
      expect(command).not.toHaveProperty("hotkeys");
    }
    for (const command of commands) {
      expect(command.editorCallback || command.callback).toEqual(
        expect.any(Function),
      );
    }
  });

  test("shows read-only system information focused and selected for manual copying", async () => {
    const { plugin, settings, addCommand } = setup();
    await new SystemInfo(plugin, settings).load();
    addCommand.mock.calls[0][0].callback?.();

    expect(mockCreateEl).toHaveBeenCalledTimes(1);
    expect(mockCreateEl).toHaveBeenCalledWith("label", {
      text: "Press Cmd+C (macOS) or Ctrl+C to copy.",
    });
    expect(mockLabel.createEl).toHaveBeenCalledWith("textarea", {
      cls: "outliner-system-info",
    });
    expect(mockTextarea.value).toMatch(/^```json\n[\s\S]*\n```$/);
    expect(JSON.parse(mockTextarea.value.slice(8, -4))).toMatchObject({
      app: { plugins: { enabledPlugins: ["obsidian-outliner"] } },
      plugin: { settings: { values: { debug: false } } },
    });
    expect(mockTextarea.readOnly).toBe(true);
    expect(mockTextarea.spellcheck).toBe(false);
    expect(mockTextarea.focus).toHaveBeenCalledTimes(1);
    expect(mockTextarea.select).toHaveBeenCalledTimes(1);
    expect(mockTextarea.focus.mock.invocationCallOrder[0]).toBeLessThan(
      mockTextarea.select.mock.invocationCallOrder[0],
    );
    expect(mockClose).not.toHaveBeenCalled();
  });

  test("renders release notes and saves the version on user close", async () => {
    const { plugin, settings, save } = setup();
    await new ReleaseNotesAnnouncement(plugin, settings).load();
    expect(mockRender).toHaveBeenCalledWith(
      plugin.app,
      expect.stringContaining("Release notes"),
      expect.anything(),
      "",
      expect.any(Component),
    );
    const component = mockRender.mock.calls[0][4];
    expect(component).not.toBe(plugin);
    expect(mockComponentLoad).toHaveBeenCalledWith(component);
    expect(mockComponentLoad.mock.invocationCallOrder[0]).toBeLessThan(
      mockRender.mock.invocationCallOrder[0],
    );
    expect(mockOpen.mock.calls[0][0].onClose()).toBeUndefined();
    expect(mockComponentUnload).toHaveBeenCalledWith(component);
    await flushPromises();
    expect(settings.previousRelease).toBe("4.12.4");
    expect(save).toHaveBeenCalledTimes(1);
  });

  test("handles render and save failures instead of leaking rejected Promises", async () => {
    const error = new Error("Render failed");
    const saveError = new Error("Storage failed");
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    mockRender.mockRejectedValue(error);
    const { plugin, settings, save } = setup();
    save.mockRejectedValue(saveError);
    await new ReleaseNotesAnnouncement(plugin, settings).load();
    mockOpen.mock.calls[0][0].onClose();
    await flushPromises();
    expect(logError).toHaveBeenCalledWith(
      "Failed to render release notes",
      error,
    );
    expect(logError).toHaveBeenCalledWith(
      "Failed to save the previous release",
      saveError,
    );
  });

  test("unloading release notes does not mark the release as read", async () => {
    const { plugin, settings, save } = setup();
    const feature = new ReleaseNotesAnnouncement(plugin, settings);
    await feature.load();
    await feature.unload();
    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockComponentUnload).toHaveBeenCalledWith(
      mockRender.mock.calls[0][4],
    );
    expect(mockComponentUnload).toHaveBeenCalledTimes(1);
    expect(settings.previousRelease).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
});

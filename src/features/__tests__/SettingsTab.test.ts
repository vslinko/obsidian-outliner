import { Plugin, PluginSettingTab, Setting, SettingGroup } from "obsidian";

import { OrderedListRenumbering, Settings } from "../../services/Settings";
import { SettingsTab } from "../SettingsTab";

jest.mock(
  "obsidian",
  () => ({
    PluginSettingTab: class {
      update = jest.fn();
    },
  }),
  { virtual: true },
);

const settingNames = [
  "Stick the cursor to the content",
  "Enhance the Tab key",
  "Enhance the Enter key",
  "Outdent empty items with Enter",
  "Vim-mode o/O inserts bullets",
  "Enhance the Ctrl+A or Cmd+A behavior",
  "Auto-expand selection to full list items",
  "Improve the style of your lists",
  "Draw vertical indentation lines",
  "Vertical indentation line click action",
  "Drag-and-Drop",
  "Ordered list renumbering",
  "Debug mode",
];

async function setup(
  stickCursor: boolean | "bullet-only" = true,
  orderedListRenumbering: OrderedListRenumbering = "start-from-1",
) {
  const saveData = jest.fn<Promise<void>, [object]>().mockResolvedValue();
  const settings = new Settings({
    loadData: async () => ({
      styleLists: true,
      debug: false,
      stickCursor,
      betterEnter: true,
      betterEnterOutdent: true,
      betterVimO: true,
      betterTab: true,
      selectAll: true,
      expandSelection: false,
      orderedListRenumbering,
      listLines: false,
      listLineAction: "toggle-folding",
      dnd: true,
      previousRelease: null,
    }),
    saveData,
  });
  await settings.load();
  const addSettingTab = jest.fn<void, [PluginSettingTab]>();
  const plugin = { app: {}, addSettingTab };
  await new SettingsTab(plugin as unknown as Plugin, settings).load();
  return { tab: addSettingTab.mock.calls[0][0], settings, saveData };
}

function renderControl(tab: PluginSettingTab, name: string) {
  const definition = tab
    .getSettingDefinitions()
    .find((item) => "name" in item && item.name === name);
  if (!definition || !("render" in definition) || !definition.render) {
    throw new Error(`Missing render definition for ${name}`);
  }
  let value: unknown;
  let onChange: ((value: unknown) => void | Promise<void>) | undefined;
  let options: Record<string, string> | undefined;
  const control = {
    setValue(next: unknown) {
      value = next;
      return this;
    },
    addOptions(next: Record<string, string>) {
      options = next;
      return this;
    },
    onChange(callback: (value: unknown) => void | Promise<void>) {
      onChange = callback;
      return this;
    },
  };
  const setting = {
    addToggle(callback: (component: typeof control) => void) {
      callback(control);
    },
    addDropdown(callback: (component: typeof control) => void) {
      callback(control);
    },
  };
  definition.render(setting as unknown as Setting, {} as SettingGroup);
  return {
    value,
    options,
    change: async (next: unknown) => {
      if (!onChange) throw new Error("Control has no change handler");
      await onChange(next);
    },
  };
}

describe("SettingsTab definitions", () => {
  test("exposes every setting in its original order, with searchable descriptions", async () => {
    const { tab } = await setup();
    const definitions = tab.getSettingDefinitions();
    expect(
      definitions.map((item) => ("name" in item ? item.name : undefined)),
    ).toEqual(settingNames);
    expect(definitions[0]).toMatchObject({
      desc: "Don't let the cursor move to the bullet position.",
    });
  });

  test.each([
    [true, "bullet-and-checkbox"],
    [false, "never"],
    ["bullet-only", "bullet-only"],
  ] as const)(
    "reads saved cursor value %s through the legacy adapter",
    async (stored, expected) => {
      const { tab } = await setup(stored);
      const control = renderControl(tab, settingNames[0]);
      expect(control.value).toBe(expected);
      expect(control.options).toEqual({
        never: "Never",
        "bullet-only": "Stick cursor out of bullets",
        "bullet-and-checkbox": "Stick cursor out of bullets and checkboxes",
      });
    },
  );

  test.each(["start-from-1", "keep-first-number", "disabled"] as const)(
    "reads the saved renumbering mode %s and offers all three modes",
    async (mode) => {
      const { tab } = await setup(true, mode);
      const control = renderControl(tab, "Ordered list renumbering");
      expect(control.value).toBe(mode);
      expect(control.options).toEqual({
        "start-from-1": "Always start from 1",
        "keep-first-number": "Start from the first item's number",
        disabled: "Don't renumber automatically",
      });
    },
  );

  test.each([
    [0, "stickCursor", "never"],
    [1, "betterTab", false],
    [3, "betterEnterOutdent", false],
    [4, "betterVimO", false],
    [5, "selectAll", false],
    [6, "expandSelection", true],
    [7, "styleLists", false],
    [8, "listLines", true],
    [9, "listLineAction", "zoom-in"],
    [10, "dnd", false],
    [11, "orderedListRenumbering", "disabled"],
    [12, "debug", true],
  ] as const)(
    "persists setting %s using the existing storage key",
    async (index, key, value) => {
      const { tab, settings, saveData } = await setup();
      await renderControl(tab, settingNames[index]).change(value);
      expect(settings.getValues()).toMatchObject({ [key]: value });
      expect(saveData).toHaveBeenCalledTimes(1);
      expect(saveData).toHaveBeenCalledWith(
        expect.objectContaining({ [key]: value }),
      );
    },
  );

  test("refreshes definitions after saving Enter changes and preserves the hidden outdent choice", async () => {
    const { tab, settings, saveData } = await setup();
    const update = jest.spyOn(tab, "update");
    saveData.mockImplementation(async () => {
      expect(update).not.toHaveBeenCalled();
    });
    await renderControl(tab, settingNames[2]).change(false);
    expect(update).toHaveBeenCalledTimes(1);
    expect(settings.overrideEnterBehaviour).toBe(false);
    expect(
      tab
        .getSettingDefinitions()
        .map((item) => ("name" in item ? item.name : undefined)),
    ).toEqual(settingNames.filter((_, index) => index !== 3));
    expect(settings.enterOutdentsEmptyListItem).toBe(true);
    saveData.mockResolvedValue();
    await renderControl(tab, settingNames[2]).change(true);
    expect(update).toHaveBeenCalledTimes(2);
    expect(
      tab
        .getSettingDefinitions()
        .map((item) => ("name" in item ? item.name : undefined)),
    ).toEqual(settingNames);
  });
});

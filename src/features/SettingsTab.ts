import { App, Plugin, PluginSettingTab, SettingDefinitionItem } from "obsidian";

import { Feature } from "./Feature";

import {
  KeepCursorWithinContent,
  OrderedListRenumbering,
  Settings,
  VerticalLinesAction,
} from "../services/Settings";

class ObsidianOutlinerPluginSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private settings: Settings,
  ) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const definitions: SettingDefinitionItem[] = [
      {
        name: "Stick the cursor to the content",
        desc: "Don't let the cursor move to the bullet position.",
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOptions({
                never: "Never",
                "bullet-only": "Stick cursor out of bullets",
                "bullet-and-checkbox":
                  "Stick cursor out of bullets and checkboxes",
              })
              .setValue(this.settings.keepCursorWithinContent)
              .onChange(async (value: KeepCursorWithinContent) => {
                this.settings.keepCursorWithinContent = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Enhance the Tab key",
        desc: "Make Tab and Shift-Tab behave the same as other outliners.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.overrideTabBehaviour)
              .onChange(async (value) => {
                this.settings.overrideTabBehaviour = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Enhance the Enter key",
        desc: "Make the Enter key behave the same as other outliners.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.overrideEnterBehaviour)
              .onChange(async (value) => {
                this.settings.overrideEnterBehaviour = value;
                await this.settings.save();
                this.update(); // Refresh definitions and search indexing.
              });
          });
        },
      },
    ];

    // Only include the outdent setting if Enter enhancement is enabled.
    if (this.settings.overrideEnterBehaviour) {
      definitions.push({
        name: "Outdent empty items with Enter",
        desc: "When enabled, Enter outdents empty items or exits the list at the top level. When disabled, Enter keeps empty bullets and checkboxes and continues the list.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.enterOutdentsEmptyListItem)
              .onChange(async (value) => {
                this.settings.enterOutdentsEmptyListItem = value;
                await this.settings.save();
              });
          });
        },
      });
    }

    definitions.push(
      {
        name: "Vim-mode o/O inserts bullets",
        desc: "Create a bullet when pressing o or O in Vim mode.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.overrideVimOBehaviour)
              .onChange(async (value) => {
                this.settings.overrideVimOBehaviour = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Enhance the Ctrl+A or Cmd+A behavior",
        desc: "Press the hotkey once to select the current list item. Press the hotkey twice to select the entire list.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.overrideSelectAllBehaviour)
              .onChange(async (value) => {
                this.settings.overrideSelectAllBehaviour = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Auto-expand selection to full list items",
        desc: "When selecting across multiple list items, include their full content and children. Selections within one item stay unchanged.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.expandSelection)
              .onChange(async (value) => {
                this.settings.expandSelection = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Improve the style of your lists",
        desc: "Styles are only compatible with built-in Obsidian themes and may not be compatible with other themes.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.betterListsStyles)
              .onChange(async (value) => {
                this.settings.betterListsStyles = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Draw vertical indentation lines",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.verticalLines)
              .onChange(async (value) => {
                this.settings.verticalLines = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Vertical indentation line click action",
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOptions({
                none: "None",
                "zoom-in": "Zoom In",
                "toggle-folding": "Toggle Folding",
              })
              .setValue(this.settings.verticalLinesAction)
              .onChange(async (value: VerticalLinesAction) => {
                this.settings.verticalLinesAction = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Drag-and-Drop",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle
              .setValue(this.settings.dragAndDrop)
              .onChange(async (value) => {
                this.settings.dragAndDrop = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Ordered list renumbering",
        desc: "Choose how Outliner renumbers ordered lists when items are added, moved or indented. This does not disable Obsidian’s own Smart lists behavior.",
        render: (setting) => {
          setting.addDropdown((dropdown) => {
            dropdown
              .addOptions({
                "start-from-1": "Always start from 1",
                "keep-first-number": "Start from the first item's number",
                disabled: "Don't renumber automatically",
              })
              .setValue(this.settings.orderedListRenumbering)
              .onChange(async (value: OrderedListRenumbering) => {
                this.settings.orderedListRenumbering = value;
                await this.settings.save();
              });
          });
        },
      },
      {
        name: "Debug mode",
        desc: "Open DevTools (Command+Option+I or Control+Shift+I) to copy the debug logs.",
        render: (setting) => {
          setting.addToggle((toggle) => {
            toggle.setValue(this.settings.debug).onChange(async (value) => {
              this.settings.debug = value;
              await this.settings.save();
            });
          });
        },
      },
    );

    return definitions;
  }
}

export class SettingsTab implements Feature {
  constructor(
    private plugin: Plugin,
    private settings: Settings,
  ) {}

  async load() {
    this.plugin.addSettingTab(
      new ObsidianOutlinerPluginSettingTab(
        this.plugin.app,
        this.plugin,
        this.settings,
      ),
    );
  }

  async unload() {}
}

import { App, Modal, Plugin } from "obsidian";

import { Feature } from "./Feature";

import { Settings } from "../services/Settings";

interface AppHiddenProps {
  internalPlugins: {
    config: { [key: string]: boolean };
  };
  isMobile: boolean;
  plugins: {
    enabledPlugins: Set<string>;
    manifests: { [key: string]: { version: string } };
  };
  vault: {
    config: object;
  };
}

class SystemInfoModal extends Modal {
  constructor(
    app: App,
    private settings: Settings,
  ) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText("System Information");

    const app = this.app as unknown as AppHiddenProps;

    const data = {
      process: {
        arch: process.arch,
        platform: process.platform,
      },
      app: {
        internalPlugins: {
          config: app.internalPlugins.config,
        },
        isMobile: app.isMobile,
        plugins: {
          enabledPlugins: Array.from(app.plugins.enabledPlugins),
          manifests: Object.keys(app.plugins.manifests).reduce(
            (acc, key) => {
              acc[key] = {
                version: app.plugins.manifests[key].version,
              };
              return acc;
            },
            {} as { [key: string]: { version: string } },
          ),
        },
        vault: {
          config: app.vault.config,
        },
      },
      plugin: {
        settings: { values: this.settings.getValues() },
      },
    };

    const text = JSON.stringify(data, null, 2);

    const label = this.contentEl.createEl("label", {
      text: "Press Cmd+C (macOS) or Ctrl+C to copy.",
    });
    const textarea = label.createEl("textarea", {
      cls: "outliner-system-info",
    });
    textarea.value = "```json\n" + text + "\n```";
    textarea.readOnly = true;
    textarea.spellcheck = false;
    textarea.focus();
    textarea.select();
  }
}

export class SystemInfo implements Feature {
  constructor(
    private plugin: Plugin,
    private settings: Settings,
  ) {}

  async load() {
    this.plugin.addCommand({
      id: "system-info",
      name: "Show System Info",
      callback: this.callback,
      hotkeys: [
        {
          modifiers: ["Mod", "Shift", "Alt"],
          key: "I",
        },
      ],
    });
  }

  async unload() {}

  private callback = () => {
    const modal = new SystemInfoModal(this.plugin.app, this.settings);
    modal.open();
  };
}

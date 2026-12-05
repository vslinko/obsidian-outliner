import { App } from "obsidian";

import { ObsidianSettings } from "../ObsidianSettings";

function makeSettings(config?: object) {
  const app = { vault: { config } } as unknown as App;
  return new ObsidianSettings(app);
}

describe("ObsidianSettings", () => {
  test.each([undefined, {}])("uses defaults for config=%j", (config) => {
    const settings = makeSettings(config);

    expect(settings.isLegacyEditorEnabled()).toBe(false);
    expect(settings.isDefaultThemeEnabled()).toBe(true);
    expect(settings.getTabsSettings()).toEqual({ useTab: true, tabSize: 4 });
    expect(settings.getFoldSettings()).toEqual({ foldIndent: true });
    expect(settings.getDefaultIndentChars()).toBe("\t");
  });

  test("reads configured values without dropping other spread properties", () => {
    const config = {
      legacyEditor: true,
      cssTheme: "custom",
      useTab: false,
      tabSize: 2,
      foldIndent: false,
      otherOption: "preserved",
    };
    const settings = makeSettings(config);

    expect(settings.isLegacyEditorEnabled()).toBe(true);
    expect(settings.isDefaultThemeEnabled()).toBe(false);
    expect(settings.getTabsSettings()).toEqual(config);
    expect(settings.getFoldSettings()).toEqual(config);
    expect(settings.getDefaultIndentChars()).toBe("  ");
    expect(config.otherOption).toBe("preserved");
  });

  test("reads current config and keeps defaults for missing properties", () => {
    const config = { useTab: false, tabSize: 3 };
    const settings = makeSettings(config);

    expect(settings.getDefaultIndentChars()).toBe("   ");
    expect(settings.isLegacyEditorEnabled()).toBe(false);
    expect(settings.isDefaultThemeEnabled()).toBe(true);
    expect(settings.getFoldSettings()).toEqual({ foldIndent: true, ...config });

    config.useTab = true;
    expect(settings.getDefaultIndentChars()).toBe("\t");
  });

  test("preserves explicit undefined overrides rather than applying new defaults", () => {
    const config: { legacyEditor?: boolean; useTab?: boolean } = {
      legacyEditor: undefined,
      useTab: undefined,
    };
    const settings = makeSettings(config);

    expect(settings.isLegacyEditorEnabled()).toBeUndefined();
    expect(settings.getTabsSettings()).toEqual({ ...config, tabSize: 4 });
    expect(settings.getDefaultIndentChars()).toBe("    ");
  });
});

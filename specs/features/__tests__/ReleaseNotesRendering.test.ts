import NativeInput from "../../../tests/jest/native-input";

describe("release notes Markdown rendering, real Obsidian", () => {
  const native = new NativeInput();

  afterEach(async () => {
    try {
      const client = await native.find("main");
      await client.evaluate(`(async () => {
        await window.outlinerReleaseNotesFixture?.unload();
        delete window.outlinerReleaseNotesFixture;
        window.ObsidianOutlinerPlugin.app.commands.removeCommand('obsidian-outliner:show-release-notes');
      })()`);
    } finally {
      native.close();
      await resetSettings();
    }
  });

  test("the existing feature opens a modal with rendered headings and links", async () => {
    await resetSettings();
    const client = await native.find("main");
    await client.evaluate(`(async () => {
      const plugin = window.ObsidianOutlinerPlugin;
      plugin.settings.previousRelease = null;
      const fixture = window.outlinerReleaseNotesFixture = plugin.createReleaseNotesFixture();
      await fixture.load();
    })()`);
    let rendered = { title: "", heading: "", issueLink: "" };
    for (let attempt = 0; attempt < 40; attempt++) {
      rendered = await client.evaluate(`(() => {
        const modal = document.querySelector('.modal');
        return {
          title: modal?.querySelector('.modal-title')?.textContent,
          heading: modal?.querySelector('.modal-content h2')?.textContent,
          issueLink: modal?.querySelector('.modal-content a[href="https://github.com/vslinko/obsidian-outliner/issues"]')?.textContent,
        };
      })()`);
      if (rendered.heading) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(rendered.title).toMatch(/^Welcome to Obsidian Outliner /);
    expect(rendered.heading).toBe("4.7.0");
    expect(rendered.issueLink).toBe("issue");
    const cleanupCalls = await client.evaluate(`(async () => {
      const feature = window.outlinerReleaseNotesFixture;
      let calls = 0;
      feature.modal.component.register(() => calls++);
      await feature.unload();
      return calls;
    })()`);
    expect(cleanupCalls).toBe(1);
  });
});

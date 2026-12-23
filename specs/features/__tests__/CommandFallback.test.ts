import NativeInput from "../../../tests/jest/native-input";

describe("command hotkey fallback, real Obsidian", () => {
  const native = new NativeInput();
  let target: "main" | "popout" = "main";

  async function connection() {
    return native.find(target);
  }

  async function pressKey(key: string, virtualKey: number) {
    const client = await connection();
    for (const type of ["rawKeyDown", "keyUp"]) {
      await client.send("Input.dispatchKeyEvent", {
        type,
        key,
        code: key,
        windowsVirtualKeyCode: virtualKey,
        nativeVirtualKeyCode: virtualKey,
      });
    }
  }

  async function pressF6() {
    await pressKey("F6", 117);
  }

  async function openMoveUpPalette() {
    await executeCommandById("command-palette:open");
    const client = await connection();
    await client.send("Input.insertText", {
      text: "Outliner Move list and sublists up",
    });
    let choices: string[] = [];
    for (let attempt = 0; attempt < 40; attempt++) {
      choices = await client.evaluate(
        "Array.from(document.querySelectorAll('.suggestion-item')).map(el => el.textContent)",
      );
      if (choices.length === 1) break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(choices).toHaveLength(1);
    expect(choices[0]).toContain("Move list and sublists up");
  }

  async function install(window: "main" | "popout") {
    const main = await native.find("main");
    target = window;
    if (window === "popout") expect(await openPopoutEditor()).toBe(true);
    await selectTestEditor({ window });
    await applyState("- parent|\n  - child");
    await getNativeListTarget({ line: 0, kind: "fold" });
    await main.evaluate("window.ObsidianOutlinerPlugin.getNativeInputTarget()");
    await main.evaluate(`(() => {
      const plugin = window.ObsidianOutlinerPlugin;
      const app = plugin.app;
      const id = 'obsidian-outliner:indent-list';
      const fixture = window.outlinerCommandFixture = plugin.createCommandFallbackFixture();
      fixture.id = id;
      fixture.previous = app.hotkeyManager.getHotkeys(id);
      app.hotkeyManager.setHotkeys(id, [{modifiers: [], key: 'F6'}]);
    })()`);
    await applyState("Plain |text");
    await selectTestEditor({ window });
    await main.evaluate("window.ObsidianOutlinerPlugin.getNativeInputTarget()");
  }

  async function calls() {
    return (await native.find("main")).evaluate(
      "window.outlinerCommandFixture.calls",
    );
  }

  beforeEach(async () => {
    await resetSettings();
    target = "main";
    await nativeInput({ action: "editorSetup" });
  });

  afterEach(async () => {
    try {
      await simulateKeydown("Escape");
      const client = await native.find("main");
      await client.evaluate(`(() => {
        const fixture = window.outlinerCommandFixture;
        if (!fixture) return;
        fixture.view.dispatch({effects: fixture.compartment.reconfigure([])});
        const manager = window.ObsidianOutlinerPlugin.app.hotkeyManager;
        if (fixture.previous === undefined) manager.removeHotkeys(fixture.id);
        else manager.setHotkeys(fixture.id, fixture.previous);
        if (fixture.extraCommand) window.removeEventListener('keydown', fixture.extraCommand, true);
        delete window.outlinerCommandFixture;
      })()`);
    } finally {
      native.close();
      await closePopoutEditor();
      await selectTestEditor({ window: "main" });
      await nativeInput({ action: "editorRestore" });
      await nativeInput({ action: "reset" });
      await resetSettings();
    }
  });

  test.each(["main", "popout"] as const)(
    "an unhandled rebound hotkey reaches the native editor once in %s",
    async (window) => {
      await install(window);
      await pressF6();
      expect(await calls()).toBe(1);
      expect((await getCurrentState()).value).toBe("fallback Plain text");
    },
  );

  test("a handled list command does not also perform the native binding", async () => {
    await install("main");
    await applyState("- first\n- second|");
    await pressF6();
    expect(await calls()).toBe(0);
    expect(await getCurrentState()).toEqual(
      await parseState("- first\n    - second|"),
    );
  });

  test("programmatic commands do not replay a completed keyboard dispatch", async () => {
    await install("main");
    await pressF6();
    expect(await calls()).toBe(1);
    await applyState("Plain |text");
    await executeCommandById("obsidian-outliner:indent-list");
    expect(await calls()).toBe(1);
    expect(await getCurrentState()).toEqual(await parseState("Plain |text"));
  });

  test("a second command in the same dispatch cannot replay the key twice", async () => {
    await install("main");
    const client = await connection();
    await client.evaluate(`(() => {
      const fixture = window.outlinerCommandFixture;
      fixture.extraCommand = event => {
        if (event.key === 'F6') window.ObsidianOutlinerPlugin.executeCommandById(fixture.id);
      };
      window.addEventListener('keydown', fixture.extraCommand, true);
    })()`);
    await pressF6();
    expect(await calls()).toBe(1);
    expect((await getCurrentState()).value).toBe("fallback Plain text");
  });

  test.each(["main", "popout"] as const)(
    "Enter in the command palette does not edit ordinary text in %s",
    async (window) => {
      await install(window);
      await applyState("aaa\nb|bb\nccc");
      await openMoveUpPalette();
      await pressKey("Enter", 13);
      expect(await getCurrentState()).toEqual(
        await parseState("aaa\nb|bb\nccc"),
      );
      expect(await calls()).toBe(0);
    },
  );

  test("mouse confirmation in the palette does not edit ordinary text", async () => {
    await install("main");
    await openMoveUpPalette();
    const client = await connection();
    await client.evaluate("document.querySelector('.suggestion-item').click()");
    expect(await getCurrentState()).toEqual(await parseState("Plain |text"));
    expect(await calls()).toBe(0);
  });

  test("Enter in the palette still performs an applicable list command", async () => {
    await install("main");
    await applyState("- first\n- sec|ond");
    await openMoveUpPalette();
    await pressKey("Enter", 13);
    expect(await getCurrentState()).toEqual(
      await parseState("- sec|ond\n- first"),
    );
    expect(await calls()).toBe(0);
  });

  test("the current search scope still forwards an unhandled hotkey", async () => {
    await install("main");
    await executeCommandById("editor:open-search");
    const client = await connection();
    expect(
      await client.evaluate(
        "!!document.querySelector('.document-search-container, .cm-search')",
      ),
    ).toBe(true);
    await selectTestEditor({ window: "main" });
    await pressF6();
    expect(await calls()).toBe(1);
    expect((await getCurrentState()).value).toBe("fallback Plain text");
  });

  test("an open editor suggestion still forwards an unhandled hotkey", async () => {
    await install("main");
    await applyState("|");
    await insertText("[");
    await insertText("[");
    const client = await connection();
    let suggestionVisible = false;
    for (let attempt = 0; attempt < 40 && !suggestionVisible; attempt++) {
      suggestionVisible =
        await client.evaluate(`Array.from(document.querySelectorAll('.suggestion-container')).some(
        element => element.getBoundingClientRect().height > 0)`);
      if (!suggestionVisible)
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(suggestionVisible).toBe(true);
    await pressF6();
    expect(await calls()).toBe(1);
    expect((await getCurrentState()).value).toBe("fallback [[]]");
  });
});

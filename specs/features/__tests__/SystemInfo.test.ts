import NativeInput from "../../../tests/jest/native-input";

test("system information is selected on open and can be copied with the native shortcut", async () => {
  const native = new NativeInput();
  let connected = false;
  try {
    await selectTestEditor({ window: "main" });
    await applyState("- |System info test");
    await getNativeListTarget({ line: 0, kind: "bullet" });
    const connection = await native.find("main");
    connected = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      await executeCommandById("obsidian-outliner:system-info");
      const info = await connection.evaluate(`(() => {
        const field = document.querySelector("textarea.outliner-system-info");
        const rect = field.getBoundingClientRect();
        return {
          value: field.value,
          focused: document.activeElement === field,
          selected: field.selectionStart === 0 && field.selectionEnd === field.value.length,
          readOnly: field.readOnly,
          label: field.labels[0].textContent,
          visible: rect.width > 0 && rect.height > 0,
          buttons: field.closest(".modal").querySelectorAll("button").length,
        };
      })()`);
      expect(info.focused).toBe(true);
      expect(info.selected).toBe(true);
      expect(info.readOnly).toBe(true);
      expect(info.visible).toBe(true);
      expect(info.label).toContain("Press Cmd+C (macOS) or Ctrl+C to copy.");
      expect(info.buttons).toBe(0);
      expect(info.value).toMatch(/^```json\n[\s\S]*\n```$/);
      expect(
        JSON.parse(info.value.slice(8, -4)).app.plugins.enabledPlugins,
      ).toContain("obsidian-outliner");

      const modifiers = process.platform === "darwin" ? 4 : 2;
      for (const type of ["keyDown", "keyUp"]) {
        await connection.send("Input.dispatchKeyEvent", {
          type,
          modifiers,
          key: "c",
          code: "KeyC",
          windowsVirtualKeyCode: 67,
        });
      }
      await connection.evaluate(`(() => {
        const target = document.createElement("textarea");
        target.id = "outliner-test-paste";
        document.querySelector(".modal-content").append(target);
        target.focus();
      })()`);
      for (const type of ["keyDown", "keyUp"]) {
        await connection.send("Input.dispatchKeyEvent", {
          type,
          modifiers,
          key: "v",
          code: "KeyV",
          windowsVirtualKeyCode: 86,
        });
      }
      const pasted = await connection.evaluate(`(async () => {
        await new Promise(requestAnimationFrame);
        const target = document.getElementById("outliner-test-paste");
        const text = target.value;
        target.remove();
        return text;
      })()`);
      expect(pasted).toBe(info.value);
      await nativeInput({ action: "escape" });
    }
  } finally {
    try {
      if (connected) await nativeInput({ action: "escape" });
    } finally {
      native.close();
    }
  }
}, 30000);

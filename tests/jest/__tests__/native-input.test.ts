import NativeInput from "../native-input";

describe("native browser input protocol", () => {
  function fixture() {
    const connection = { send: jest.fn().mockResolvedValue({}) };
    const find = jest.fn().mockResolvedValue(connection);
    const input = Object.assign(new NativeInput(), { find });
    return { input, find, connection };
  }

  test.each(["main", "popout"])(
    "inserts text into the %s target",
    async (window) => {
      const { input, find, connection } = fixture();
      const text = "日本語 😀";
      await input.run({ action: "insertText", window, text });
      expect(find).toHaveBeenCalledWith(window);
      expect(connection.send).toHaveBeenCalledTimes(1);
      expect(connection.send).toHaveBeenCalledWith("Input.insertText", {
        text,
      });
    },
  );

  test.each([
    ["Escape", "Escape", "Escape", 0, 27],
    ["KeyO", "o", "KeyO", 0, 79],
    ["Shift-KeyO", "O", "KeyO", 8, 79],
  ])(
    "%s uses trusted DOM keydown and keyup",
    async (keys, key, code, modifiers, virtualCode) => {
      const { input, connection } = fixture();
      await input.run({ action: "keydown", keys, window: "popout" });
      expect(connection.send.mock.calls).toEqual([
        [
          "Input.dispatchKeyEvent",
          {
            type: "rawKeyDown",
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: virtualCode,
            nativeVirtualKeyCode: virtualCode,
          },
        ],
        [
          "Input.dispatchKeyEvent",
          {
            type: "keyUp",
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: virtualCode,
            nativeVirtualKeyCode: virtualCode,
          },
        ],
      ]);
    },
  );

  test.each([
    ["enter", 0],
    ["shiftEnter", 8],
  ])(
    "%s sends the Enter text with the correct modifier",
    async (action, modifiers) => {
      const { input, find, connection } = fixture();
      await input.run({ action, window: "main" });
      expect(find).toHaveBeenCalledWith("main");
      expect(connection.send.mock.calls).toEqual([
        [
          "Input.dispatchKeyEvent",
          {
            type: "keyDown",
            key: "Enter",
            code: "Enter",
            modifiers,
            text: "\r",
            unmodifiedText: "\r",
            windowsVirtualKeyCode: 13,
            nativeVirtualKeyCode: 13,
          },
        ],
        [
          "Input.dispatchKeyEvent",
          {
            type: "keyUp",
            key: "Enter",
            code: "Enter",
            modifiers,
            windowsVirtualKeyCode: 13,
            nativeVirtualKeyCode: 13,
          },
        ],
      ]);
    },
  );

  test("rejects unsupported native keys without sending partial input", async () => {
    const { input, connection } = fixture();
    await expect(
      input.run({ action: "keydown", keys: "KeyQ" }),
    ).rejects.toThrow("Unsupported native test key KeyQ");
    expect(connection.send).not.toHaveBeenCalled();
  });
});

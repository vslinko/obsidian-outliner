/* eslint-disable @typescript-eslint/no-explicit-any */
import { BetterListsStyles } from "../BetterListsStyles";
import { VerticalLines } from "../VerticalLines";

jest.mock("obsidian", () => ({}), { virtual: true });

test.each(["better-list-styles", "vertical-lines"])(
  "%s clears its interval on the same main window that created it",
  async (kind) => {
    jest.useFakeTimers();
    const mainWindow = {
      setInterval: jest.fn((callback: () => void, delay: number) =>
        setInterval(callback, delay),
      ),
      clearInterval: jest.fn((timer: ReturnType<typeof setInterval>) =>
        clearInterval(timer),
      ),
    };
    (globalThis as any).window = mainWindow;
    (globalThis as any).document = {
      body: {
        classList: {
          contains: () => false,
          add: jest.fn(),
          remove: jest.fn(),
        },
      },
    };
    try {
      const settings = { betterListsStyles: true, verticalLines: true } as any;
      const obsidianSettings = { isDefaultThemeEnabled: () => true } as any;
      const feature =
        kind === "better-list-styles"
          ? new BetterListsStyles(settings, obsidianSettings)
          : new VerticalLines(
              { registerEditorExtension: jest.fn() } as any,
              settings,
              obsidianSettings,
              {} as any,
            );
      await feature.load();
      expect(mainWindow.setInterval).toHaveBeenCalledWith(
        expect.any(Function),
        1000,
      );
      expect(jest.getTimerCount()).toBe(1);
      await feature.unload();
      expect(mainWindow.clearInterval).toHaveBeenCalledWith(
        mainWindow.setInterval.mock.results[0].value,
      );
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
      delete (globalThis as any).window;
      delete (globalThis as any).document;
    }
  },
);

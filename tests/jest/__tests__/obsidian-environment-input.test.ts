import ObsidianEnvironment from "../obsidian-environment";

jest.mock("jest-environment-node", () => ({
  TestEnvironment: class {
    global = {};
    async setup() {}
    async teardown() {}
  },
}));
jest.mock("../native-input", () =>
  jest.fn().mockImplementation(() => ({
    run: jest.fn().mockResolvedValue(undefined),
    close: jest.fn(),
  })),
);

async function fixture(window: "main" | "popout" = "main") {
  const environment = Object.create(
    ObsidianEnvironment.prototype,
  ) as ObsidianEnvironment;
  Object.assign(environment, { global: {} });
  await environment.setup();
  const runCommand = jest
    .spyOn(environment, "runCommand")
    .mockResolvedValue({ window });
  return { environment, runCommand };
}

describe("global input helpers", () => {
  test.each(["main", "popout"] as const)(
    "insertText preserves the API and routes the selected %s editor to CDP",
    async (window) => {
      const { environment, runCommand } = await fixture(window);
      await environment.global.insertText("[[日本語 😀");
      expect(runCommand).toHaveBeenCalledTimes(1);
      expect(runCommand).toHaveBeenCalledWith("getNativeInputTarget");
      expect(environment.nativeInput.run).toHaveBeenCalledWith({
        action: "insertText",
        window,
        text: "[[日本語 😀",
      });
    },
  );

  test.each(["Escape", "KeyO", "Shift-KeyO"])(
    "%s uses the selected editor's native DOM route",
    async (keys) => {
      const { environment, runCommand } = await fixture("popout");
      await environment.global.simulateKeydown(keys);
      expect(runCommand).toHaveBeenCalledWith("getNativeInputTarget");
      expect(environment.nativeInput.run).toHaveBeenCalledWith({
        action: "keydown",
        keys,
        window: "popout",
      });
    },
  );

  test("other keys still use the CodeMirror scope route", async () => {
    const { environment, runCommand } = await fixture();
    await environment.global.simulateKeydown("Shift-ArrowDown");
    expect(runCommand).toHaveBeenCalledWith(
      "simulateKeydown",
      "Shift-ArrowDown",
    );
    expect(environment.nativeInput.run).not.toHaveBeenCalled();
  });

  test("a missing selected editor fails instead of typing into an arbitrary window", async () => {
    const { environment, runCommand } = await fixture();
    runCommand.mockRejectedValue(new Error("No test editor"));
    await expect(environment.global.insertText("text")).rejects.toThrow(
      "No test editor",
    );
    expect(environment.nativeInput.run).not.toHaveBeenCalled();
  });
});

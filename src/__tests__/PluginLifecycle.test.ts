import { App, PluginManifest } from "obsidian";

import ObsidianOutlinerPlugin from "../ObsidianOutlinerPlugin";
import ObsidianOutlinerPluginWithTests from "../ObsidianOutlinerPluginWithTests";

const mockCleanup: (() => void)[] = [];
const originalWebSocket = globalThis.WebSocket;

function bridgeSocket() {
  const socket = {
    close: jest.fn(),
    send: jest.fn(),
    addEventListener: jest.fn(),
  };
  Object.assign(globalThis, { WebSocket: jest.fn(() => socket) });
  return socket;
}
jest.mock(
  "obsidian",
  () => ({
    Plugin: class {
      register(cleanup: () => void) {
        mockCleanup.push(cleanup);
      }
    },
    PluginSettingTab: class {},
    Modal: class {},
  }),
  { virtual: true },
);

function plugin() {
  return new ObsidianOutlinerPlugin({} as App, {} as PluginManifest);
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("plugin lifecycle boundaries", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockCleanup.length = 0;
    Object.assign(globalThis, { window: { setTimeout, clearTimeout } });
  });

  afterEach(() => {
    for (const cleanup of mockCleanup.splice(0)) cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
    Reflect.deleteProperty(globalThis, "window");
    Object.assign(globalThis, { WebSocket: originalWebSocket });
  });

  test("void unload starts all cleanup before returning, even after a rejection", async () => {
    const instance = plugin();
    const error = new Error("cleanup failed");
    const report = jest.spyOn(console, "error").mockImplementation(() => {});
    const imeUnload = jest.fn().mockRejectedValue(error);
    const first = jest.fn().mockReturnValue(new Promise<void>(() => {}));
    const second = jest.fn().mockResolvedValue(undefined);
    Object.assign(instance, {
      imeDetector: { unload: imeUnload },
      features: [{ unload: first }, { unload: second }],
    });

    expect(instance.onunload()).toBeUndefined();
    expect(imeUnload).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    await flushPromises();
    expect(report).toHaveBeenCalledWith(
      "Failed to unload Outliner IME detector",
      error,
    );
  });

  test("unload tolerates a partially initialized plugin", () => {
    expect(() => plugin().onunload()).not.toThrow();
  });

  test("test bridge waits for async onload and cancels its connection timer on cleanup", async () => {
    let ready: () => void;
    const loading = new Promise<void>((resolve) => {
      ready = resolve;
    });
    jest
      .spyOn(ObsidianOutlinerPlugin.prototype, "onload")
      .mockReturnValue(loading);
    const instance = new ObsidianOutlinerPluginWithTests(
      {} as App,
      {} as PluginManifest,
    );
    const connect = jest
      .spyOn(instance, "connect")
      .mockResolvedValue(undefined);
    const previousPlatform = process.env.TEST_PLATFORM;
    process.env.TEST_PLATFORM = "linux";
    try {
      const loaded = instance.onload();
      expect(Reflect.get(window, "ObsidianOutlinerPlugin")).toBeUndefined();
      expect(jest.getTimerCount()).toBe(0);
      ready();
      await loaded;
      expect(Reflect.get(window, "ObsidianOutlinerPlugin")).toBe(instance);
      expect(jest.getTimerCount()).toBe(1);
      for (const cleanup of mockCleanup.splice(0)) cleanup();
      jest.runAllTimers();
      expect(connect).not.toHaveBeenCalled();
      expect(instance.onunload()).toBeUndefined();
      expect(Reflect.get(window, "ObsidianOutlinerPlugin")).toBeUndefined();
    } finally {
      if (previousPlatform === undefined) delete process.env.TEST_PLATFORM;
      else process.env.TEST_PLATFORM = previousPlatform;
    }
  });

  test("unload during test preparation closes the socket and prevents a late ready message", async () => {
    const instance = new ObsidianOutlinerPluginWithTests(
      {} as App,
      {} as PluginManifest,
    );
    const socket = bridgeSocket();
    let prepared: () => void;
    jest.spyOn(instance, "prepareForTests").mockReturnValue(
      new Promise<void>((resolve) => {
        prepared = resolve;
      }),
    );
    const connecting = instance.connect();
    expect(mockCleanup).toHaveLength(1);
    instance.onunload();
    for (const cleanup of mockCleanup.splice(0)) cleanup();
    prepared();
    await connecting;
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(socket.send).not.toHaveBeenCalled();
    expect(socket.addEventListener).not.toHaveBeenCalled();
  });

  test("successful test bridge is closed by component cleanup", async () => {
    const instance = new ObsidianOutlinerPluginWithTests(
      {} as App,
      {} as PluginManifest,
    );
    const socket = bridgeSocket();
    jest.spyOn(instance, "prepareForTests").mockResolvedValue(undefined);
    await instance.connect();
    expect(socket.send).toHaveBeenCalledWith("ready");
    expect(socket.addEventListener).toHaveBeenCalledWith(
      "message",
      expect.any(Function),
    );
    expect(socket.close).not.toHaveBeenCalled();
    instance.onunload();
    for (const cleanup of mockCleanup.splice(0)) cleanup();
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  test("a failed ready send closes its socket immediately and cleanup stays idempotent", async () => {
    const instance = new ObsidianOutlinerPluginWithTests(
      {} as App,
      {} as PluginManifest,
    );
    const socket = bridgeSocket();
    const error = new Error("ready send failed");
    jest.spyOn(instance, "prepareForTests").mockResolvedValue(undefined);
    socket.send.mockImplementation(() => {
      throw error;
    });
    await expect(instance.connect()).rejects.toBe(error);
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(socket.addEventListener).not.toHaveBeenCalled();
    for (const cleanup of mockCleanup.splice(0)) cleanup();
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  test("test bridge preparation failure is handled by the void timer callback and releases its socket", async () => {
    jest
      .spyOn(ObsidianOutlinerPlugin.prototype, "onload")
      .mockResolvedValue(undefined);
    const instance = new ObsidianOutlinerPluginWithTests(
      {} as App,
      {} as PluginManifest,
    );
    const socket = bridgeSocket();
    const error = new Error("preparation failed");
    jest.spyOn(instance, "prepareForTests").mockRejectedValue(error);
    const report = jest.spyOn(console, "error").mockImplementation(() => {});
    const previousPlatform = process.env.TEST_PLATFORM;
    process.env.TEST_PLATFORM = "linux";
    try {
      await instance.onload();
      jest.runAllTimers();
      await flushPromises();
      expect(report).toHaveBeenCalledWith(
        "Failed to connect Outliner test bridge",
        error,
      );
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(socket.addEventListener).not.toHaveBeenCalled();
      instance.onunload();
      for (const cleanup of mockCleanup.splice(0)) cleanup();
      expect(socket.close).toHaveBeenCalledTimes(1);
      expect(socket.send).not.toHaveBeenCalled();
    } finally {
      if (previousPlatform === undefined) delete process.env.TEST_PLATFORM;
      else process.env.TEST_PLATFORM = previousPlatform;
    }
  });
});

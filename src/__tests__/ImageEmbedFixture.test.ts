import type { App, PluginManifest } from "obsidian";

import ObsidianOutlinerPluginWithTests from "../ObsidianOutlinerPluginWithTests";

jest.mock(
  "obsidian",
  () => ({ Plugin: class {}, PluginSettingTab: class {}, Modal: class {} }),
  { virtual: true },
);

const imageName = "outliner-test-image-embed.png";
const originalWindow = globalThis.window;

interface FixtureEntry {
  path: string;
  data?: ArrayBuffer;
}

function setup() {
  const files = new Map<string, FixtureEntry>();
  const vault = {
    getAbstractFileByPath: jest.fn((path: string) => files.get(path) ?? null),
    getFileByPath: jest.fn((path: string) => {
      const entry = files.get(path);
      return entry?.data ? entry : null;
    }),
    createBinary: jest.fn(async (path: string, data: ArrayBuffer) => {
      const file = { path, data };
      files.set(path, file);
      return file;
    }),
  };
  const trashFile = jest.fn(async (file: FixtureEntry) => {
    files.delete(file.path);
  });
  const instance = new ObsidianOutlinerPluginWithTests(
    {} as App,
    {} as PluginManifest,
  );
  Object.assign(instance, {
    app: { vault, fileManager: { trashFile } },
    editor: {
      isImageEmbedSelected: () => false,
      view: {
        dom: {
          ownerDocument: { documentElement: { dataset: {} } },
          querySelector: (): null => null,
        },
        contentDOM: { querySelector: (): null => null },
      },
    },
  });
  const bridge = instance as unknown as {
    testImageEmbed(
      opts: TestImageEmbedCommand,
    ): Promise<TestImageEmbedSnapshot>;
  };
  const run = (action: "create" | "cleanup") =>
    bridge.testImageEmbed({ action });
  return { files, vault, trashFile, run };
}

describe("image embed fixture ownership", () => {
  beforeEach(() => {
    Object.assign(globalThis, { window: { atob: globalThis.atob } });
  });

  afterEach(() => {
    if (originalWindow === undefined)
      Reflect.deleteProperty(globalThis, "window");
    else Object.assign(globalThis, { window: originalWindow });
  });

  test.each(["file", "folder"])(
    "refuses a pre-existing %s and preserves it when failed setup is cleaned up",
    async (kind) => {
      const { files, vault, trashFile, run } = setup();
      const data = new Uint8Array([80, 82, 54, 55, 49]).buffer;
      const existing = {
        path: imageName,
        data: kind === "file" ? data : undefined,
      };
      files.set(imageName, existing);

      await expect(run("create")).rejects.toThrow("fixture already exists");
      await run("cleanup");

      expect(files.get(imageName)).toBe(existing);
      expect(existing.data).toBe(kind === "file" ? data : undefined);
      expect(vault.createBinary).not.toHaveBeenCalled();
      expect(trashFile).not.toHaveBeenCalled();
    },
  );

  test("removes only its own created file, and repeated cleanup is harmless", async () => {
    const { files, vault, trashFile, run } = setup();
    await run("create");
    const owned = files.get(imageName);
    expect(vault.createBinary).toHaveBeenCalledWith(
      imageName,
      expect.any(ArrayBuffer),
    );
    expect(owned?.data?.byteLength).toBeGreaterThan(0);

    await run("cleanup");
    await run("cleanup");

    expect(files.has(imageName)).toBe(false);
    expect(trashFile).toHaveBeenCalledTimes(1);
    expect(trashFile).toHaveBeenCalledWith(owned);
  });

  test("failed creation does not give cleanup ownership of a later file", async () => {
    const { files, vault, trashFile, run } = setup();
    vault.createBinary.mockRejectedValueOnce(new Error("creation failed"));
    await expect(run("create")).rejects.toThrow("creation failed");
    const existing = { path: imageName, data: new ArrayBuffer(1) };
    files.set(imageName, existing);

    await run("cleanup");

    expect(files.get(imageName)).toBe(existing);
    expect(trashFile).not.toHaveBeenCalled();
  });

  test("preserves a replacement file at the same path", async () => {
    const { files, trashFile, run } = setup();
    await run("create");
    const replacement = { path: imageName, data: new ArrayBuffer(1) };
    files.set(imageName, replacement);

    await run("cleanup");

    expect(files.get(imageName)).toBe(replacement);
    expect(trashFile).not.toHaveBeenCalled();
  });

  test("does not trash a fixture that is already absent", async () => {
    const { files, trashFile, run } = setup();
    await run("create");
    files.delete(imageName);

    await run("cleanup");

    expect(trashFile).not.toHaveBeenCalled();
  });

  test("retains ownership after a failed trash operation so cleanup can retry", async () => {
    const { files, trashFile, run } = setup();
    await run("create");
    trashFile.mockRejectedValueOnce(new Error("trash failed"));
    await expect(run("cleanup")).rejects.toThrow("trash failed");
    expect(files.has(imageName)).toBe(true);

    await run("cleanup");

    expect(files.has(imageName)).toBe(false);
    expect(trashFile).toHaveBeenCalledTimes(2);
  });
});

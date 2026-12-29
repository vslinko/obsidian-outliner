/** @jest-environment node */
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import os from "node:os";
import * as path from "node:path";

import installZoomFixture from "../zoom-fixture";

// Exact upstream manifest bytes, not a mocked successful hash. The generated
// companion bundle is deliberately not vendored or executed by Node tests.
const manifest = `{
  "id": "obsidian-zoom",
  "name": "Zoom",
  "version": "1.1.2",
  "minAppVersion": "1.1.16",
  "description": "Zoom into heading and lists.",
  "author": "Viacheslav Slinko",
  "authorUrl": "https://github.com/vslinko",
  "isDesktopOnly": false
}
`;

describe("pinned Zoom fixture installation", () => {
  const originalCwd = process.cwd();
  const originalOffline = process.env.OUTLINER_ZOOM_FIXTURE_DIR;
  let root: string;
  let vault: string;
  let offline: string;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "outliner-zoom-test-"));
    vault = path.join(root, "vault");
    offline = path.join(root, "offline");
    await fs.mkdir(path.join(vault, ".obsidian"), { recursive: true });
    await fs.mkdir(offline);
    await fs.writeFile(path.join(vault, ".obsidian/app.json"), "{}");
    await fs.writeFile(
      path.join(vault, ".obsidian/community-plugins.json"),
      JSON.stringify(["obsidian-outliner", "other-companion"]),
    );
    process.chdir(root);
    process.env.OUTLINER_ZOOM_FIXTURE_DIR = offline;
    fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network"));
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    if (originalOffline === undefined)
      delete process.env.OUTLINER_ZOOM_FIXTURE_DIR;
    else process.env.OUTLINER_ZOOM_FIXTURE_DIR = originalOffline;
    jest.restoreAllMocks();
    await fs.rm(root, { recursive: true, force: true });
  });

  test("accepts the real manifest digest before rejecting a missing offline bundle", async () => {
    expect(createHash("sha256").update(manifest).digest("hex")).toBe(
      "26aab971230096c6353da6d0b365237ca73359c8382882b8735dcabe2579cd3e",
    );
    await fs.writeFile(path.join(offline, "manifest.json"), manifest);
    await expect(installZoomFixture(vault)).rejects.toMatchObject({
      code: "ENOENT",
      path: path.join(offline, "main.js"),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("fails explicitly on a missing offline fixture without fetching", async () => {
    await expect(installZoomFixture(vault)).rejects.toMatchObject({
      code: "ENOENT",
      path: path.join(offline, "manifest.json"),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects corrupted offline bytes before touching the vault or other plugins", async () => {
    await fs.writeFile(path.join(offline, "manifest.json"), manifest + " ");
    await expect(installZoomFixture(vault)).rejects.toThrow("SHA256 mismatch");
    await expect(
      fs.access(path.join(vault, ".obsidian/plugins/obsidian-zoom")),
    ).rejects.toThrow();
    expect(
      JSON.parse(
        await fs.readFile(
          path.join(vault, ".obsidian/community-plugins.json"),
          "utf8",
        ),
      ),
    ).toEqual(["obsidian-outliner", "other-companion"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("does not redownload a corrupt temporary cache", async () => {
    delete process.env.OUTLINER_ZOOM_FIXTURE_DIR;
    jest.spyOn(os, "tmpdir").mockReturnValue(root);
    const cache = path.join(root, "obsidian-outliner-zoom-1.1.2");
    await fs.mkdir(cache);
    await fs.writeFile(path.join(cache, "manifest.json"), "corrupt");
    await expect(installZoomFixture(vault)).rejects.toThrow("SHA256 mismatch");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("verifies fixed public downloads before writing anything to the cache", async () => {
    delete process.env.OUTLINER_ZOOM_FIXTURE_DIR;
    jest.spyOn(os, "tmpdir").mockReturnValue(root);
    fetchMock.mockResolvedValueOnce(new Response(manifest));
    fetchMock.mockResolvedValueOnce(new Response("corrupt bundle"));
    await expect(installZoomFixture(vault)).rejects.toThrow("SHA256 mismatch");
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://github.com/vslinko/obsidian-zoom/releases/download/1.1.2/manifest.json",
      "https://github.com/vslinko/obsidian-zoom/releases/download/1.1.2/main.js",
    ]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    await expect(
      fs.access(path.join(root, "obsidian-outliner-zoom-1.1.2")),
    ).rejects.toThrow();
  });

  test("refuses an arbitrary non-test vault before doing any IO or network", async () => {
    await expect(
      installZoomFixture(path.join(root, "personal")),
    ).rejects.toThrow("disposable Jest vault");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

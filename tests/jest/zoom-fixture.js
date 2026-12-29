/* eslint-disable @typescript-eslint/no-require-imports -- Node-only Jest fixture installer. */
/* eslint-disable obsidianmd/no-nodejs-modules -- These assets are installed only in the disposable Jest vault. */
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");

// Audited MIT release, tag commit 1ebdb58daf57b943a3ade18ff427e391c05f7bd8.
// Never import/execute the bundle in Node, resolve latest, or send credentials.
const RELEASE =
  "https://github.com/vslinko/obsidian-zoom/releases/download/1.1.2/";
const HASHES = {
  "manifest.json":
    "26aab971230096c6353da6d0b365237ca73359c8382882b8735dcabe2579cd3e",
  "main.js": "0989474cf934ded5e31f0bcf16f9ba3dba7e21c282d1a42f83ebd2fe75f0d862",
  "styles.css":
    "c0e1faa3838d08147db0c3c954088893fd5715577c420318b62da8114478c0ee",
  LICENSE: "e5c5729389713a8c0164302faae6db8911a82083309579a88c2c2ff020e52550",
};
const MAX_BYTES = 1024 * 1024;

function verify(file, bytes) {
  if (
    bytes.length > MAX_BYTES ||
    createHash("sha256").update(bytes).digest("hex") !== HASHES[file]
  )
    throw new Error(
      `Zoom 1.1.2 fixture SHA256 mismatch or oversized asset: ${file}`,
    );
  return bytes;
}

async function download(file) {
  const response = await fetch(RELEASE + file, {
    signal: AbortSignal.timeout(15000),
    credentials: "omit",
  });
  if (!response.ok)
    throw new Error(`Zoom fixture download ${file}: HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES)
      throw new Error(`Zoom fixture download too large: ${file}`);
    chunks.push(chunk);
  }
  return verify(file, Buffer.concat(chunks));
}

// OUTLINER_ZOOM_FIXTURE_DIR: offline directory containing the three exact
// release assets. Missing/corrupt offline OR cached assets fail, never skip or
// silently redownload. Without it, missing assets use a fixed public HTTPS URL
// and the OS temporary cache. LICENSE is shipped locally, not fetched.
module.exports = async function installZoomFixture(vaultDir) {
  if (path.resolve(vaultDir) !== path.join(process.cwd(), "vault"))
    throw new Error("Zoom fixture must target the disposable Jest vault");
  const configDir = path.join(vaultDir, ".obsidian");
  await fs.access(path.join(configDir, "app.json"));
  const communityPath = path.join(configDir, "community-plugins.json");
  const enabled = JSON.parse(await fs.readFile(communityPath, "utf8"));
  const offline = process.env.OUTLINER_ZOOM_FIXTURE_DIR;
  const source =
    offline || path.join(os.tmpdir(), "obsidian-outliner-zoom-1.1.2");
  const assets = [];
  for (const file of Object.keys(HASHES)) {
    let bytes;
    if (file === "LICENSE") {
      bytes = verify(
        file,
        await fs.readFile(path.join(__dirname, "fixtures/zoom-LICENSE")),
      );
      // A supplied/cached license must not hide corruption either. An absent
      // copy is fine because the exact upstream license ships with this helper.
      try {
        verify(file, await fs.readFile(path.join(source, file)));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    } else {
      try {
        bytes = verify(file, await fs.readFile(path.join(source, file)));
      } catch (error) {
        if (error.code !== "ENOENT" || offline) throw error;
        bytes = await download(file);
      }
    }
    assets.push([file, bytes]);
  }
  // Only fully hash-verified assets enter the cache or the synthetic vault.
  if (!offline) {
    await fs.mkdir(source, { recursive: true });
    for (const [file, bytes] of assets)
      await fs.writeFile(path.join(source, file), bytes);
  }
  const target = path.join(configDir, "plugins/obsidian-zoom");
  await fs.mkdir(target, { recursive: true });
  for (const [file, bytes] of assets)
    await fs.writeFile(path.join(target, file), bytes);
  await fs.writeFile(
    path.join(target, "data.json"),
    JSON.stringify({
      debug: false,
      zoomOnClick: false,
      zoomOnClickMobile: false,
    }),
  );
  // Preserve other companions, but Zoom is enabled only by its focused suite.
  await fs.writeFile(
    communityPath,
    JSON.stringify(enabled.filter((id) => id !== "obsidian-zoom")),
  );
};

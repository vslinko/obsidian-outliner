import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function checkSummary(summary) {
  // The pinned Action can exit successfully with an inconclusive scan.
  assert.match(summary, /^\*\*Strict mode:\*\*/m, "Strict mode was not used");
  assert.match(
    summary,
    /^\*\*Overall:\*\* Passed(?: ·|$)/m,
    "Obsidian policy checks did not conclusively pass",
  );
  for (const scanner of ["scanner-eslint", "scanner-stylelint"]) {
    const section = summary.split(`\n## ${scanner}\n`)[1]?.split("\n## ")[0];
    assert.ok(section, `${scanner} results are missing`);
    assert.doesNotMatch(
      section,
      /\| (?:skipped|inconclusive) \|/,
      `${scanner} did not run conclusively`,
    );
    assert.match(
      section,
      /\| (?:passed|failed) \|/,
      `${scanner} has no results`,
    );
  }
}

export function checkAssets(directory, tag = "") {
  const json = (file) =>
    JSON.parse(readFileSync(resolve(directory, file), "utf8"));
  for (const file of ["dist/main.js", "manifest.json", "styles.css"]) {
    const stat = statSync(resolve(directory, file));
    assert.ok(stat.isFile() && stat.size > 0, `${file} is empty or not a file`);
  }
  const manifest = json("manifest.json");
  const pkg = json("package.json");
  const lock = json("package-lock.json");
  assert.equal(pkg.version, manifest.version, "Package version mismatch");
  assert.equal(lock.version, manifest.version, "Lockfile version mismatch");
  assert.equal(lock.packages[""].version, manifest.version);
  assert.equal(json("versions.json")[manifest.version], manifest.minAppVersion);
  if (tag) assert.equal(manifest.version, tag, "Release tag version mismatch");
  const bundle = readFileSync(resolve(directory, "dist/main.js"), "utf8");
  for (const marker of [
    "getListGuideSnapshot",
    "ObsidianOutlinerPluginWithTests",
    "ws://127.0.0.1:8080",
  ]) {
    assert.ok(
      !bundle.includes(marker),
      `Test bridge found in bundle: ${marker}`,
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    if (process.argv[2] === "summary") {
      checkSummary(readFileSync(process.argv[3], "utf8"));
    } else if (process.argv[2] === "assets") {
      checkAssets(process.cwd(), process.env.RELEASE_TAG);
    } else {
      throw new Error("Expected summary <file> or assets");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

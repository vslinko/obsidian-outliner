import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkAssets, checkSummary } from "./obsidian-workflow.mjs";

const summary = `# Obsidian workflow results

**Strict mode:** policy enforcement is active; policy errors fail the build.

**Overall:** Passed · **Errors:** 0 · **Warnings:** 0

## scanner-stylelint

| Rule ID | Severity | Status | Location | Message | Remediation |
| --- | --- | --- | --- | --- | --- |
| scanner-stylelint-passed | recommendation | passed | — | No issues. | — |

## scanner-eslint

| Rule ID | Severity | Status | Location | Message | Remediation |
| --- | --- | --- | --- | --- | --- |
| scanner-eslint-passed | recommendation | passed | — | No issues. | — |

## Coverage

Partial parity; this is not the remote server verdict.
`;

test("a conclusive strict policy summary passes", () => {
  checkSummary(summary);
  checkSummary(summary.replace("recommendation | passed", "warning | failed"));
});

for (const [name, changed] of [
  ["advisory", summary.replace("Strict mode:", "Advisory mode:")],
  ["failed", summary.replace("Overall:** Passed", "Overall:** Failed")],
  [
    "inconclusive",
    summary.replace("Overall:** Passed", "Overall:** Inconclusive"),
  ],
  ["missing scanner", summary.replace("## scanner-eslint", "## other")],
  ["skipped scanner", summary.replace("| passed |", "| skipped |")],
  ["unavailable scanner", summary.replace("| passed |", "| inconclusive |")],
  ["missing summary", ""],
]) {
  test(`${name} policy results do not count as a pass`, () => {
    assert.throws(() => checkSummary(changed));
  });
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "outliner-release-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (file, value) =>
    writeFileSync(
      join(dir, file),
      typeof value === "string" ? value : JSON.stringify(value),
    );
  mkdirSync(join(dir, "dist"));
  put("dist/main.js", "module.exports = class Plugin {};");
  put("styles.css", ".outliner { color: var(--text-normal); }");
  put("manifest.json", { version: "4.16.1", minAppVersion: "1.15.0" });
  put("package.json", { version: "4.16.1" });
  put("package-lock.json", {
    version: "4.16.1",
    packages: { "": { version: "4.16.1" } },
  });
  put("versions.json", { "4.16.1": "1.15.0" });
  return { dir, put };
}

test("production assets pass for a PR and matching release tag without a JS version literal", (t) => {
  const { dir } = fixture(t);
  checkAssets(dir);
  checkAssets(dir, "4.16.1");
  assert.throws(() => checkAssets(dir, "4.16.2"), /tag version mismatch/);
});

for (const file of ["dist/main.js", "manifest.json", "styles.css"]) {
  test(`${file} must exist and be nonempty`, (t) => {
    const { dir, put } = fixture(t);
    put(file, "");
    assert.throws(() => checkAssets(dir));
    rmSync(join(dir, file));
    assert.throws(() => checkAssets(dir));
  });
}

for (const [file, value] of [
  ["package.json", { version: "4.16.0" }],
  [
    "package-lock.json",
    { version: "4.16.0", packages: { "": { version: "4.16.1" } } },
  ],
  [
    "package-lock.json",
    { version: "4.16.1", packages: { "": { version: "4.16.0" } } },
  ],
  ["versions.json", { "4.16.1": "1.14.0" }],
]) {
  test(`${file} must agree with the manifest`, (t) => {
    const { dir, put } = fixture(t);
    put(file, value);
    assert.throws(() => checkAssets(dir));
  });
}

for (const marker of [
  "getListGuideSnapshot",
  "ObsidianOutlinerPluginWithTests",
  "ws://127.0.0.1:8080",
]) {
  test(`test bridge marker ${marker} blocks asset publication`, (t) => {
    const { dir, put } = fixture(t);
    put("dist/main.js", `module.exports = ${JSON.stringify(marker)};`);
    assert.throws(() => checkAssets(dir), /Test bridge/);
  });
}

const cli = fileURLToPath(new URL("./obsidian-workflow.mjs", import.meta.url));
function runCli(dir, args, env = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: dir,
    env: { PATH: process.env.PATH, ...env },
    encoding: "utf8",
  });
  assert.ifError(result.error);
  return result;
}

test("summary CLI reads the supplied path and returns a failing exit status on rejection", (t) => {
  const { dir, put } = fixture(t);
  const path = join(dir, "runner summary.md");
  put("runner summary.md", summary);
  assert.equal(runCli(dir, ["summary", path]).status, 0);
  put(
    "runner summary.md",
    summary.replace("Overall:** Passed", "Overall:** Inconclusive"),
  );
  assert.equal(runCli(dir, ["summary", path]).status, 1);
  assert.equal(runCli(dir, ["summary", join(dir, "missing.md")]).status, 1);
  assert.equal(runCli(dir, ["summary"]).status, 1);
});

test("assets CLI uses cwd and RELEASE_TAG, without relying on a bundle version literal", (t) => {
  const { dir } = fixture(t);
  assert.equal(runCli(dir, ["assets"]).status, 0);
  assert.equal(runCli(dir, ["assets"], { RELEASE_TAG: "4.16.1" }).status, 0);
  assert.equal(runCli(dir, ["assets"], { RELEASE_TAG: "4.16.2" }).status, 1);
  assert.equal(runCli(dir, ["invalid-command"]).status, 1);
});

test("assets CLI rejects missing/empty production output and a test-enabled bundle", (t) => {
  const { dir, put } = fixture(t);
  put("dist/main.js", "ws://127.0.0.1:8080");
  assert.equal(runCli(dir, ["assets"]).status, 1);
  put("dist/main.js", "");
  assert.equal(runCli(dir, ["assets"]).status, 1);
  rmSync(join(dir, "dist/main.js"));
  assert.equal(runCli(dir, ["assets"]).status, 1);
});

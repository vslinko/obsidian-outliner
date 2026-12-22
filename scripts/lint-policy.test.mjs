import { ESLint } from "eslint";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const eslint = new ESLint({
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  overrideConfig: {
    // These tests repeatedly lint different text at the same path. CI's
    // single-run optimization assumes immutable files and reuses stale types.
    languageOptions: {
      parserOptions: { disallowAutomaticSingleRunInference: true },
    },
    linterOptions: { noInlineConfig: true },
    rules: { "@typescript-eslint/no-explicit-any": "error" },
  },
});

const files = [
  "src/ObsidianOutlinerPluginWithTests.ts",
  "src/__mocks__.ts",
  "src/editor/index.ts",
  "src/features/SystemInfo.ts",
  "src/services/Logger.ts",
  "src/services/ObsidianSettings.ts",
  "src/ObsidianOutlinerPlugin.ts",
  "src/features/VerticalLines.ts",
  "src/features/DragAndDrop.ts",
  "src/features/EditorSelectionsBehaviourOverride.ts",
  "src/features/BetterListsStyles.ts",
  "src/features/ListsFoldingCommands.ts",
  "src/features/ListsMovementCommands.ts",
  "src/features/ReleaseNotesAnnouncement.ts",
  "src/features/SettingsTab.ts",
  "src/root/index.ts",
  "tests/jest/test-globals.d.ts",
  "tests/jest/bridge-server.js",
];

// Treat ignored-directive warnings as failures too: restoring a suppression
// must fail even when the code underneath it no longer contains explicit any.
test("reviewed sources pass lint without inline configuration", async () => {
  const results = await eslint.lintFiles(files);
  assert.equal(results.length, files.length);
  const diagnostics = results.flatMap(({ filePath, messages }) =>
    messages.map(({ line, message }) => `${filePath}:${line}: ${message}`),
  );
  assert.deepEqual(diagnostics, []);
});

test("policy rejects explicit any", async () => {
  const [result] = await eslint.lintText("export type Unsafe = any;\n", {
    filePath: files[0],
  });
  assert.ok(
    result.messages.some(
      ({ ruleId }) => ruleId === "@typescript-eslint/no-explicit-any",
    ),
  );
});

for (const [ruleId, source] of [
  ["@typescript-eslint/no-floating-promises", "Promise.resolve();"],
  [
    "@typescript-eslint/await-thenable",
    "async function check() { await 1; } void check;",
  ],
  [
    "@typescript-eslint/no-misused-promises",
    "import { Plugin } from 'obsidian'; export class Test extends Plugin { async onunload() {} }",
  ],
  [
    "@typescript-eslint/no-unnecessary-type-assertion",
    "const value = 'test'; export const copy = value as typeof value;",
  ],
  [
    "@typescript-eslint/no-this-alias",
    "export class Test { self() { const self = this; return self; } }",
  ],
  ["no-console", "console.info('loaded');"],
  ["obsidianmd/no-global-this", "export const root = globalThis;"],
  ["obsidianmd/prefer-window-timers", "setTimeout(() => {}, 0);"],
  ["obsidianmd/prefer-create-el", "document.createElement('div');"],
  [
    "obsidianmd/no-static-styles-assignment",
    "document.body.style.display = 'none';",
  ],
  [
    "obsidianmd/settings-tab/prefer-setting-definitions",
    "import { PluginSettingTab } from 'obsidian'; export class Test extends PluginSettingTab { display() {} }",
  ],
  [
    "obsidianmd/settings-tab/prefer-update-over-display",
    "import { PluginSettingTab } from 'obsidian'; export class Test extends PluginSettingTab { display() {} refresh() { this.display(); } }",
  ],
]) {
  test(`policy rejects ${ruleId}`, async () => {
    const [result] = await eslint.lintText(source, { filePath: files[0] });
    assert.ok(
      result.messages.some((message) => message.ruleId === ruleId),
      JSON.stringify(result.messages),
    );
  });
}

test("project policy rejects default command hotkeys", async () => {
  const [result] = await eslint.lintText(
    "import { Plugin } from 'obsidian'; export function add(plugin: Plugin) { plugin.addCommand({id: 'test', name: 'Test', hotkeys: [{modifiers: ['Mod'], key: 'T'}], callback: () => {}}); }",
    { filePath: files[0] },
  );
  assert.ok(
    result.messages.some(
      ({ ruleId }) => ruleId === "obsidianmd/commands/no-default-hotkeys",
    ),
    JSON.stringify(result.messages),
  );
});

test("Node harness requires explicit exceptions for native timers", async () => {
  const [result] = await eslint.lintText(
    "clearTimeout(setTimeout(() => {}, 0));",
    { filePath: "tests/jest/wait-for-ready.js" },
  );
  assert.equal(result.messages.length, 2);
  assert.ok(
    result.messages.every(
      ({ ruleId }) => ruleId === "obsidianmd/prefer-window-timers",
    ),
  );
});

test("Jest startup helper documents its file-level Node timer exception", async () => {
  const harnessEslint = new ESLint({
    cwd: fileURLToPath(new URL("../", import.meta.url)),
  });
  const [result] = await harnessEslint.lintFiles(
    "tests/jest/wait-for-ready.js",
  );
  assert.deepEqual(result.messages, []);
  assert.equal(result.suppressedMessages.length, 2);
  for (const { ruleId, suppressions } of result.suppressedMessages) {
    assert.equal(ruleId, "obsidianmd/prefer-window-timers");
    assert.ok(
      suppressions.every(
        ({ kind, justification }) =>
          kind === "directive" &&
          justification.includes("Jest startup runs in Node"),
      ),
    );
  }
});

test("Node harness rejects require imports", async () => {
  const [result] = await eslint.lintText(
    "const { setTimeout } = require('node:timers'); setTimeout(() => {}, 0);",
    { filePath: "tests/jest/wait-for-ready.js" },
  );
  assert.ok(
    result.messages.some(
      ({ ruleId }) => ruleId === "@typescript-eslint/no-require-imports",
    ),
  );
});

for (const directive of [
  "/* eslint-disable @typescript-eslint/no-explicit-any */",
  "// eslint-disable-next-line @typescript-eslint/no-explicit-any",
  "/* eslint @typescript-eslint/no-explicit-any: off */",
]) {
  test(`policy rejects ${directive} even without any`, async () => {
    const [result] = await eslint.lintText(
      `${directive}\nexport const safe = true;\n`,
      { filePath: files[0] },
    );
    assert.ok(
      result.messages.some(({ message }) => message.includes("noInlineConfig")),
    );
  });
}

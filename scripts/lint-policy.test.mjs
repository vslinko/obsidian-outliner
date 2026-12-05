import { ESLint } from "eslint";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const eslint = new ESLint({
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  overrideConfig: {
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

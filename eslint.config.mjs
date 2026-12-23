import eslint from "@eslint/js";
import obsidianmd from "eslint-plugin-obsidianmd";
import tseslint from "typescript-eslint";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/__tests__/**"],
    plugins: { obsidianmd },
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "no-console": ["error", { allow: ["debug", "warn", "error"] }],
      "obsidianmd/no-global-this": "error",
      "obsidianmd/prefer-window-timers": "error",
      "obsidianmd/prefer-create-el": "error",
      "obsidianmd/no-static-styles-assignment": "error",
      // Retain existing command hotkeys by project policy.
      "obsidianmd/commands/no-default-hotkeys": "off",
      "obsidianmd/settings-tab/prefer-setting-definitions": "error",
      "obsidianmd/settings-tab/prefer-update-over-display": "error",
    },
  },
  {
    files: ["tests/jest/wait-for-ready.js", "tests/jest/bridge-server.js"],
    plugins: { obsidianmd },
    languageOptions: {
      sourceType: "commonjs",
      // This helper runs in the Node-only Jest setup, not inside Obsidian.
      globals: {
        module: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
      },
    },
    rules: {
      // Keep Node timer exceptions documented in the Jest harness.
      "obsidianmd/prefer-window-timers": "error",
    },
  },
);

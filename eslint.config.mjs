import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([
    ".output/**",
    ".nitro/**",
    ".tanstack/**",
    "dist/**",
    "node_modules/**",
    "src/routeTree.gen.ts",
    "playwright-report/**",
    "test-results/**",
    ".lighthouseci/**",
    ".e2e/**",
    "ci-reports/**",
    ".data/**",
  ]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  // Last: turns off every stylistic rule that Prettier owns, so lint and format never disagree.
  prettier,
]);

import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";

// Layers. Tests may cross them; dynamic import() is not checked here. A layer is matched by its "@/" alias and by
// relative paths, the folder itself ("../engine") as well as anything inside it ("../../engine/report"); package
// imports never match. Regexes, not globs: a glob that blocks a folder cannot let one file inside it back in
// (contracts/client, server/fns). The probe imports in scripts/ci/lint-layers.test.ts keep these patterns honest.
const TESTS = ["**/*.test.ts", "**/*.test.tsx"];
const layer = (name, message, allow = []) => ({
  regex: `^(@/|(\\.\\.?/)+)(.*/)?${name}${allow.length ? `(?!/(${allow.join("|")})$)` : ""}(/.*)?$`,
  message,
});
const NO_ENGINE = layer("engine", "The engine runs on the server only.");
const NO_SERVER = layer(
  "server",
  "Server code stays on the server; browser code calls it only through the server functions in @/server/fns and @/server/lab.",
  ["fns", "lab"],
);
const UI = "The UI depends on this layer, never the other way round.";
const NO_UI = [layer("components", UI), layer("routes", UI)];
const NO_LIB = layer("lib", "lib/ holds browser helpers. Formats the server shares live in @/contracts/format.");
const CONTRACTS_CLIENT =
  "Import contract types and constants from @/contracts/client: the schemas bring zod into the browser.";
// Node globals do not exist in the browser. Build-time settings come from import.meta.env (VITE_ names only).
const NODE_GLOBALS = ["process", "Buffer", "__dirname", "__filename", "require", "module", "exports", "global"].map(
  (name) => ({ name, message: "Browser code runs without Node globals; use import.meta.env or a browser API." }),
);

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
  {
    // Browser code: the components, the page routes (not the server-only API routes), and the helpers they share.
    files: ["src/components/**", "src/routes/**", "src/lib/**", "src/design/**"],
    ignores: ["src/routes/api/**", "src/routes/actions\\[.\\]json.ts", ...TESTS],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [NO_ENGINE, NO_SERVER, layer("contracts", CONTRACTS_CLIENT, ["client"])],
        },
      ],
      "no-restricted-globals": ["error", ...NODE_GLOBALS],
    },
  },
  {
    files: ["src/engine/**"],
    ignores: TESTS,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [...NO_UI, NO_LIB, layer("server", "The server calls the engine, not the other way round.")],
        },
      ],
    },
  },
  {
    files: ["src/contracts/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...NO_UI,
            NO_ENGINE,
            NO_LIB,
            layer("server", "The contracts are shared by every layer and depend on none."),
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/**"],
    ignores: [
      ...TESTS,
      // Temporary: imports the share helpers from @/components/landing/share-pct, which moves to contracts with the
      // share card. Drop this line then.
      "src/server/actions.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: [...NO_UI, NO_LIB] }],
    },
  },
  {
    // CommonJS config files (lighthouserc.cjs) load with require().
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Last: turns off every stylistic rule that Prettier owns, so lint and format never disagree.
  prettier,
]);

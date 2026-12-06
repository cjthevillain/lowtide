import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier/flat";
import { defineConfig, globalIgnores } from "eslint/config";

// Layers. Tests may cross them; dynamic import() is not checked here.
const TESTS = ["**/*.test.ts", "**/*.test.tsx"];
const layer = (what, why) => ({ group: what, message: why });
const NO_ENGINE = layer(["@/engine", "@/engine/**", "**/engine/**"], "The engine runs on the server only.");
const NO_SERVER = layer(
  ["@/server/**", "**/server/**", "!@/server/fns", "!@/server/lab"],
  "Server code stays on the server; browser code calls it only through the server functions in @/server/fns and @/server/lab.",
);
const NO_UI = layer(
  ["@/components", "@/components/**", "@/routes", "@/routes/**", "**/components/**", "**/routes/**"],
  "The UI depends on this layer, never the other way round.",
);
const CONTRACTS_CLIENT =
  "Import contract types and constants from @/contracts/client: the schemas bring zod into the browser.";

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
          paths: [
            { name: "@/contracts", message: CONTRACTS_CLIENT },
            { name: "@/server", message: NO_SERVER.message },
          ],
          patterns: [
            NO_ENGINE,
            NO_SERVER,
            layer(["@/contracts/**", "**/contracts/**", "!@/contracts/client"], CONTRACTS_CLIENT),
          ],
        },
      ],
    },
  },
  {
    files: ["src/engine/**"],
    ignores: TESTS,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            NO_UI,
            layer(["@/server", "@/server/**", "**/server/**"], "The server calls the engine, not the other way round."),
          ],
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
            NO_UI,
            NO_ENGINE,
            layer(
              ["@/server", "@/server/**", "**/server/**"],
              "The contracts are shared by every layer and depend on none.",
            ),
          ],
        },
      ],
    },
  },
  // Last: turns off every stylistic rule that Prettier owns, so lint and format never disagree.
  prettier,
]);

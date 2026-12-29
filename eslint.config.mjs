import js from "@eslint/js";
import typescriptEslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import globals from "globals";

export default [
    {
        ignores: ["dist/", "node_modules/", "public/"]
    },

    js.configs.recommended,

    {
        files: ["**/*.{ts,tsx,js,mjs}"],

        plugins: {
            "@typescript-eslint": typescriptEslint
        },

        languageOptions: {
            parser: tsParser,
            ecmaVersion: 2022,
            sourceType: "module",
            globals: {
                ...globals.browser
            }
        },

        rules: {
            // handled by tsc (`npm run typecheck`), the base rules produce
            // false positives on TypeScript syntax
            "no-unused-vars": 0,
            "no-undef": 0,
            "no-useless-escape": 0,
            "no-loss-of-precision": 0,
            "no-useless-assignment": 0
        }
    },

    {
        files: ["vite.config.ts", "vitest.config.ts", "eslint.config.mjs", ".prettierrc.js", "tests/**"],
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.vitest
            }
        }
    }
];

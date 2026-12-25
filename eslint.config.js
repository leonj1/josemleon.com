import globals from "globals";
import pluginJs from "@eslint/js";

export default [
  { ignores: ["dist/**", "metrics-ingest/**"] },
  {
    files: ["src/**/*.js", "server/**/*.js", "tests/**/*.js", "*.config.js"],
    ...pluginJs.configs.recommended,
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      ecmaVersion: 2022,
      sourceType: "module",
    },
  },
];

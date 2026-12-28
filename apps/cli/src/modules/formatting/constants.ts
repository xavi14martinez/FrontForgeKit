/**
 * Defines the Prettier dependency, configuration files and package scripts.
 */

/** Pins the latest stable Prettier release verified for this module. */
export const PRETTIER_VERSION = "3.10.3";

/** Defines the Prettier package name. */
export const PRETTIER_PACKAGE_NAME = "prettier";

/** Defines configuration files generated or recognized by the module. */
export const PRETTIER_CONFIGURATION_FILES = [
  ".prettierrc",
  ".prettierrc.json",
  ".prettierrc.json5",
  ".prettierrc.yaml",
  ".prettierrc.yml",
  ".prettierrc.toml",
  ".prettierrc.js",
  ".prettierrc.cjs",
  ".prettierrc.mjs",
  ".prettierrc.cts",
  ".prettierrc.mts",
  "prettier.config.js",
  "prettier.config.cjs",
  "prettier.config.mjs",
  "prettier.config.cts",
  "prettier.config.mts",
] as const;

/** Defines the Prettier ignore file. */
export const PRETTIER_IGNORE_FILE = ".prettierignore";

/** Defines default paths and files excluded from formatting. */
export const PRETTIER_IGNORE_ENTRIES = [
  "node_modules",
  "dist",
  "coverage",
  ".angular",
  ".cloudflare",
  "android",
  "ios",
  "playwright-report",
  "test-results",
  ".git",
  "pnpm-lock.yaml",
  "package-lock.json",
  "npm-shrinkwrap.json",
] as const;

/** Defines package scripts added by the Formatting module. */
export const FORMATTING_PACKAGE_SCRIPTS = {
  format: "prettier . --write",
  "format:check": "prettier . --check",
} as const;

/** Defines the default Prettier configuration for frontend projects. */
export const DEFAULT_PRETTIER_CONFIGURATION = {
  singleQuote: true,
  semi: true,
  trailingComma: "all",
  printWidth: 100,
} as const;

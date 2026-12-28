/**
 * Defines package versions and generated configuration for Git Hooks.
 */

export const HUSKY_VERSION = "9.1.7";
export const LINT_STAGED_VERSION = "17.7.1";

export const HUSKY_PACKAGE_NAME = "husky";
export const LINT_STAGED_PACKAGE_NAME = "lint-staged";

export const MINIMUM_NODE_VERSION = "22.22.1";

export const HUSKY_DIRECTORY = ".husky";
export const PRE_COMMIT_HOOK = "pre-commit";

export const LINT_STAGED_CONFIGURATION_FILE = ".lintstagedrc.json";

export const LINT_STAGED_CONFIGURATION_FILES = [
  ".lintstagedrc",
  ".lintstagedrc.json",
  ".lintstagedrc.yaml",
  ".lintstagedrc.yml",
  ".lintstagedrc.js",
  ".lintstagedrc.cjs",
  ".lintstagedrc.mjs",
  ".lintstagedrc.ts",
  ".lintstagedrc.cts",
  ".lintstagedrc.mts",
  "lint-staged.config.js",
  "lint-staged.config.cjs",
  "lint-staged.config.mjs",
  "lint-staged.config.ts",
  "lint-staged.config.cts",
  "lint-staged.config.mts",
] as const;

/**
 * Default lint-staged configuration.
 *
 * Checks staged changes for whitespace errors and conflict markers without
 * requiring a particular formatter or linter to be installed.
 */
export const DEFAULT_LINT_STAGED_CONFIGURATION = {
  "**/*": "git diff --cached --check --",
} as const;

/**
 * Returns the pre-commit command for the selected package manager.
 */
export function getPreCommitCommand(packageManager: "pnpm" | "npm"): string {
  return packageManager === "pnpm"
    ? "pnpm exec lint-staged"
    : "npx --no-install lint-staged";
}

/**
 * Returns the command used to activate Husky Git hooks.
 */
export function getHuskySetupCommand(packageManager: "pnpm" | "npm"): {
  command: string;
  args: string[];
} {
  return packageManager === "pnpm"
    ? {
        command: "pnpm",
        args: ["exec", "husky"],
      }
    : {
        command: "npx",
        args: ["--no-install", "husky"],
      };
}

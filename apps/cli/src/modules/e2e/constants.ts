/**
 * Defines the dependency versions and filesystem conventions used by the
 * Playwright end-to-end testing module.
 */

/**
 * Pins the latest stable Playwright Test version verified for this release.
 */
export const PLAYWRIGHT_VERSION = "1.66.1";

/**
 * Defines the Playwright package installed in frontend projects.
 */
export const PLAYWRIGHT_PACKAGE_NAME = "@playwright/test";

/**
 * Lists the configuration filenames recognized by Playwright.
 */
export const PLAYWRIGHT_CONFIGURATION_FILES = [
  "playwright.config.ts",
  "playwright.config.mts",
  "playwright.config.cts",
  "playwright.config.js",
  "playwright.config.mjs",
  "playwright.config.cjs",
] as const;

/**
 * Defines the generated Playwright configuration filename.
 */
export const DEFAULT_PLAYWRIGHT_CONFIGURATION = "playwright.config.ts";

/**
 * Defines the generated directory for end-to-end test files.
 */
export const E2E_TEST_DIRECTORY = "e2e";

/**
 * Defines the generated smoke test filename.
 */
export const E2E_EXAMPLE_TEST_FILE = "e2e/example.spec.ts";

/**
 * Defines the minimum Node.js version supported by FrontForgeKit modules.
 */
export const MINIMUM_NODE_VERSION = "22.12.0";

/**
 * Defines the development server settings used by React projects.
 */
export const REACT_E2E_SERVER = {
  host: "127.0.0.1",
  port: 4173,
  url: "http://127.0.0.1:4173",
} as const;

/**
 * Defines the development server settings used by Angular projects.
 */
export const ANGULAR_E2E_SERVER = {
  host: "127.0.0.1",
  port: 4200,
  url: "http://127.0.0.1:4200",
} as const;

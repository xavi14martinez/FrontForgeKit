/**
 * Defines the dependency version and filesystem conventions used by the
 * accessibility auditing module.
 */

/**
 * Pins the latest stable axe-core Playwright integration verified for this release.
 */
export const AXE_PLAYWRIGHT_VERSION = "4.14.1";

/**
 * Defines the package used to integrate axe-core with Playwright.
 */
export const AXE_PLAYWRIGHT_PACKAGE_NAME = "@axe-core/playwright";

/**
 * Defines the Playwright dependency required by the accessibility module.
 */
export const PLAYWRIGHT_PACKAGE_NAME = "@playwright/test";

/**
 * Lists the Playwright configuration filenames recognized by the module.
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
 * Defines the generated accessibility test filename.
 */
export const ACCESSIBILITY_TEST_FILE = "e2e/accessibility.spec.ts";

/**
 * Defines the tag used to select accessibility tests independently.
 */
export const ACCESSIBILITY_TEST_TAG = "@accessibility";

/**
 * Defines the WCAG standards and conformance levels included in automated audits.
 */
export const WCAG_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
] as const;

/**
 * Defines the stable dependencies and configuration conventions used by
 * the testing module.
 */

/**
 * Pins the stable package versions verified for this release.
 */
export const TESTING_DEPENDENCIES = {
  vitest: "5.1.2",
  jsdom: "31.3.0",
  "@testing-library/react": "16.3.3",
  "@testing-library/dom": "10.4.2",
  "@testing-library/user-event": "14.6.15",
  "@testing-library/jest-dom": "8.0.0",
} as const;

/**
 * Lists the configuration filenames recognized by the React testing module.
 */
export const VITEST_CONFIGURATION_FILES = [
  "vitest.config.ts",
  "vitest.config.mts",
  "vitest.config.cts",
  "vitest.config.js",
  "vitest.config.mjs",
  "vitest.config.cjs",
] as const;

/**
 * Lists the Vite configuration filenames recognized by the React installer.
 */
export const VITE_CONFIGURATION_FILES = [
  "vite.config.ts",
  "vite.config.mts",
  "vite.config.js",
  "vite.config.mjs",
] as const;

/**
 * Defines the generated React testing setup file.
 */
export const REACT_TEST_SETUP_FILE = "src/test/setup.ts";

/**
 * Defines the generated React Vitest configuration filename.
 */
export const REACT_VITEST_CONFIGURATION_FILE = "vitest.config.ts";

/**
 * Defines the minimum Vite version supported by Vitest 5.
 */
export const MINIMUM_VITE_VERSION = "6.4.0";

/**
 * Defines the minimum Node.js version supported by Vitest 5.
 */
export const MINIMUM_NODE_VERSION = "22.12.0";

/**
 * Defines the Angular CLI workspace configuration filename.
 */
export const ANGULAR_CONFIGURATION_FILE = "angular.json";

/**
 * Defines Lighthouse CI dependencies, configuration files and package scripts.
 */

/** Pins the latest stable Lighthouse CI CLI release verified for this module. */
export const LIGHTHOUSE_CI_VERSION = "0.18.0";

/** Defines the Lighthouse CI CLI package name. */
export const LIGHTHOUSE_CI_PACKAGE_NAME = "@lhci/cli";

/** Defines supported Lighthouse CI configuration filenames. */
export const LIGHTHOUSE_CONFIGURATION_FILES = [
  ".lighthouserc.cjs",
  "lighthouserc.cjs",
  ".lighthouserc.mjs",
  "lighthouserc.mjs",
  ".lighthouserc.js",
  "lighthouserc.js",
  ".lighthouserc.json",
  "lighthouserc.json",
  ".lighthouserc.yml",
  "lighthouserc.yml",
  ".lighthouserc.yaml",
  "lighthouserc.yaml",
] as const;

/** Defines the default Lighthouse CI configuration filename. */
export const LIGHTHOUSE_CONFIGURATION_FILE = ".lighthouserc.json";

/** Defines the Git ignore entry used for generated Lighthouse reports. */
export const LIGHTHOUSE_GITIGNORE_ENTRY = ".lighthouseci";

/** Defines package scripts added by the Performance module. */
export const PERFORMANCE_PACKAGE_SCRIPTS = {
  performance: "npm run build && lhci autorun",
  "performance:check": "lhci autorun",
  "performance:open": "lhci open",
} as const;

/** Defines the number of Lighthouse runs used to reduce measurement variance. */
export const LIGHTHOUSE_NUMBER_OF_RUNS = 3;

/** Defines the initial non-blocking performance score threshold. */
export const LIGHTHOUSE_MINIMUM_PERFORMANCE_SCORE = 0.8;

/** Defines the local directory where HTML Lighthouse reports are exported. */
export const LIGHTHOUSE_REPORT_DIRECTORY = ".lighthouseci/reports";

/**
 * Defines the version and filesystem conventions used by the Nx module.
 */

/**
 * Pins the latest stable Nx version verified for this release.
 */
export const NX_VERSION = "24.2.1";

/**
 * Defines the npm package name used by Nx.
 */
export const NX_PACKAGE_NAME = "nx";

/**
 * Defines the Nx workspace configuration filename.
 */
export const NX_CONFIGURATION_FILENAME = "nx.json";

/**
 * Defines the cache directories that should not be committed.
 */
export const NX_GITIGNORE_ENTRIES = [
  "/.nx/cache",
  "/.nx/workspace-data",
  "/.nx/installation",
] as const;

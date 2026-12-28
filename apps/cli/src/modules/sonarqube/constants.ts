/**
 * Defines the dependency versions and filesystem conventions used by the
 * SonarQube integration module.
 */

/**
 * Pins the latest stable SonarScanner for npm version verified for this release.
 */
export const SONAR_SCANNER_VERSION = "5.1.0";

/**
 * Defines the official SonarSource scanner package.
 */
export const SONAR_SCANNER_PACKAGE_NAME = "@sonar/scan";

/**
 * Defines the SonarQube project configuration filename.
 */
export const SONAR_CONFIGURATION_FILE = "sonar-project.properties";

/**
 * Defines the scanner working directory ignored by Git.
 */
export const SONAR_GITIGNORE_ENTRY = "/.scannerwork";

/**
 * Defines the minimum Node.js version required by SonarScanner for npm v5.
 */
export const MINIMUM_NODE_VERSION = "22.12.0";

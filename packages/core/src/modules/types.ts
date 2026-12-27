/**
 * Defines the result of registering a module in a project manifest.
 */
export type ModuleRegistrationResult = "added" | "already-installed";

/**
 * Defines the accepted format for FrontForgeKit module identifiers.
 */
export const MODULE_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

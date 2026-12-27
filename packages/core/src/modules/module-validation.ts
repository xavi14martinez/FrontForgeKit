/**
 * Validates module identifiers and manifest module collections.
 */

import { MODULE_ID_PATTERN } from "./types.js";

/**
 * Checks whether a value follows the FrontForgeKit module identifier format.
 */
export function isValidModuleId(value: string): boolean {
  return MODULE_ID_PATTERN.test(value);
}

/**
 * Returns a validation message for an invalid module identifier.
 */
export function getModuleIdError(value: string): string | undefined {
  if (!value.trim()) {
    return "Module identifier is required.";
  }

  if (!isValidModuleId(value)) {
    return "Use lowercase letters, numbers and single hyphens. The identifier must start with a letter.";
  }

  return undefined;
}

/**
 * Checks whether a manifest contains duplicate module identifiers.
 */
export function hasDuplicateModules(moduleIds: readonly string[]): boolean {
  return new Set(moduleIds).size !== moduleIds.length;
}

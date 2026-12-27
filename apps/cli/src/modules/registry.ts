/**
 * Central registry of modules supported by FrontForgeKit.
 *
 * Module implementations are added here only when their installers,
 * compatibility rules and tests are ready.
 */

import type { ModuleDefinition } from "./types.js";

/**
 * Contains all currently implemented and available modules.
 */
export const MODULE_REGISTRY: readonly ModuleDefinition[] = [];

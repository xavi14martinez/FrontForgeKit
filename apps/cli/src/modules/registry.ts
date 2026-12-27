/**
 * Central registry of modules supported by FrontForgeKit.
 *
 * A module is registered here only after its installer, compatibility
 * requirements and automated tests are implemented.
 */

import { installNxModule } from "./nx/install-nx.js";
import { installTestingModule } from "./testing/install-testing.js";

import type { ModuleDefinition } from "./types.js";

/**
 * Contains all currently implemented and available modules.
 */
export const MODULE_REGISTRY: readonly ModuleDefinition[] = [
  {
    id: "nx",
    name: "Nx",
    description:
      "Add Nx workspace capabilities, task orchestration and build caching.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installNxModule,
  },
  {
    id: "testing",
    name: "Testing",
    description:
      "Add framework-native unit testing with Vitest and Testing Library.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installTestingModule,
  },
];

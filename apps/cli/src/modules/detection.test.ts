/**
 * Tests for module lookup, compatibility and installation detection.
 */

import { describe, expect, it } from "vitest";

import {
  checkModuleCompatibility,
  findModule,
  getAvailableModules,
  getInstalledModules,
  getUnknownInstalledModuleIds,
} from "./detection.js";

import type { FrontForgeKitManifest, ProjectInfo } from "@frontforgekit/core";

import type { ModuleDefinition } from "./types.js";

const project: ProjectInfo = {
  rootPath: "/projects/example",
  packageJsonPath: "/projects/example/package.json",
  packageName: "example",
  framework: "react",
  packageManager: "pnpm",
  hasTypeScript: true,
};

const nxModule: ModuleDefinition = {
  id: "nx",
  name: "Nx",
  description: "Add Nx workspace capabilities.",
  frameworks: ["react", "angular"],
  packageManagers: ["pnpm", "npm"],
  requiresTypeScript: true,
  install: async () => undefined,
};

const reactOnlyModule: ModuleDefinition = {
  ...nxModule,
  id: "react-tooling",
  name: "React tooling",
  frameworks: ["react"],
};

const manifest: FrontForgeKitManifest = {
  schemaVersion: 1,
  project: {
    framework: "react",
    packageManager: "pnpm",
  },
  modules: ["nx", "legacy-module"],
};

describe("checkModuleCompatibility", () => {
  it("accepts a compatible project", () => {
    expect(checkModuleCompatibility(nxModule, project)).toEqual({
      compatible: true,
    });
  });

  it("rejects an unsupported framework", () => {
    const result = checkModuleCompatibility(nxModule, {
      ...project,
      framework: "unknown",
    });

    expect(result.compatible).toBe(false);
    expect(result.reason).toContain("does not support");
  });

  it("rejects an unsupported package manager", () => {
    const result = checkModuleCompatibility(nxModule, {
      ...project,
      packageManager: "bun",
    });

    expect(result.compatible).toBe(false);
    expect(result.reason).toContain("package manager");
  });

  it("rejects projects without required TypeScript support", () => {
    const result = checkModuleCompatibility(nxModule, {
      ...project,
      hasTypeScript: false,
    });

    expect(result.compatible).toBe(false);
    expect(result.reason).toContain("requires TypeScript");
  });
});

describe("getAvailableModules", () => {
  it("returns compatible modules that are not installed", () => {
    expect(
      getAvailableModules(project, { ...manifest, modules: [] }, [
        nxModule,
        reactOnlyModule,
      ]),
    ).toEqual([nxModule, reactOnlyModule]);
  });

  it("excludes modules already registered in the manifest", () => {
    expect(
      getAvailableModules(project, manifest, [nxModule, reactOnlyModule]),
    ).toEqual([reactOnlyModule]);
  });

  it("excludes incompatible modules", () => {
    expect(
      getAvailableModules(
        { ...project, framework: "angular" },
        { ...manifest, modules: [] },
        [reactOnlyModule],
      ),
    ).toEqual([]);
  });
});

describe("getInstalledModules", () => {
  it("returns installed modules known by the registry", () => {
    expect(getInstalledModules(manifest, [nxModule, reactOnlyModule])).toEqual([
      nxModule,
    ]);
  });
});

describe("getUnknownInstalledModuleIds", () => {
  it("returns manifest identifiers missing from the registry", () => {
    expect(getUnknownInstalledModuleIds(manifest, [nxModule])).toEqual([
      "legacy-module",
    ]);
  });
});

describe("findModule", () => {
  it("finds a module by identifier", () => {
    expect(findModule("nx", [nxModule])).toBe(nxModule);
  });

  it("returns undefined for an unknown identifier", () => {
    expect(findModule("unknown", [nxModule])).toBeUndefined();
  });
});

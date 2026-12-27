import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  getManifestPath,
  initializeManifest,
  readManifest,
} from "./manifest.js";

import type { ProjectInfo } from "../project/types.js";

describe("FrontForgeKit manifest", () => {
  let temporaryDirectory: string | undefined;

  async function createProjectDirectory(): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-manifest-"),
    );

    return temporaryDirectory;
  }

  function createProject(rootPath: string): ProjectInfo {
    return {
      rootPath,
      packageJsonPath: path.join(rootPath, "package.json"),
      packageName: "example-app",
      framework: "react",
      packageManager: "pnpm",
      hasTypeScript: true,
    };
  }

  afterEach(async () => {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("resolves the manifest path", async () => {
    const directory = await createProjectDirectory();

    expect(getManifestPath(directory)).toBe(
      path.join(directory, ".frontforgekit.json"),
    );
  });

  it("initializes a new project manifest", async () => {
    const directory = await createProjectDirectory();

    const manifest = await initializeManifest(createProject(directory));

    expect(manifest).toEqual({
      schemaVersion: 1,
      project: {
        framework: "react",
        packageManager: "pnpm",
      },
      modules: [],
    });

    const fileContent = await readFile(getManifestPath(directory), "utf8");

    expect(JSON.parse(fileContent)).toEqual(manifest);
  });

  it("reads an existing manifest", async () => {
    const directory = await createProjectDirectory();

    await initializeManifest(createProject(directory));

    await expect(readManifest(directory)).resolves.toEqual({
      schemaVersion: 1,
      project: {
        framework: "react",
        packageManager: "pnpm",
      },
      modules: [],
    });
  });

  it("returns null when no manifest exists", async () => {
    const directory = await createProjectDirectory();

    await expect(readManifest(directory)).resolves.toBeNull();
  });

  it("does not overwrite an existing manifest", async () => {
    const directory = await createProjectDirectory();

    await initializeManifest(createProject(directory));

    const manifestPath = getManifestPath(directory);
    const originalContent = await readFile(manifestPath, "utf8");

    await expect(initializeManifest(createProject(directory))).rejects.toThrow(
      "already initialized",
    );

    await expect(readFile(manifestPath, "utf8")).resolves.toBe(originalContent);
  });

  it("rejects malformed manifests", async () => {
    const directory = await createProjectDirectory();

    await writeFile(
      getManifestPath(directory),
      JSON.stringify({
        schemaVersion: 99,
        modules: [],
      }),
    );

    await expect(readManifest(directory)).rejects.toThrow(
      "unsupported structure",
    );
  });
});

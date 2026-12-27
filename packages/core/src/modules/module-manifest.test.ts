/**
 * Tests for safe module registration in FrontForgeKit manifests.
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  registerManifestModule,
  unregisterManifestModule,
} from "./module-manifest.js";
import { initializeManifest, readManifest } from "../manifest/manifest.js";

import type { ProjectInfo } from "../project/types.js";

describe("FrontForgeKit module manifest operations", () => {
  let temporaryDirectory: string | undefined;

  async function createInitializedProject(): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-modules-"),
    );

    const project: ProjectInfo = {
      rootPath: temporaryDirectory,
      packageJsonPath: path.join(temporaryDirectory, "package.json"),
      packageName: "example-app",
      framework: "react",
      packageManager: "pnpm",
      hasTypeScript: true,
    };

    await initializeManifest(project);

    return temporaryDirectory;
  }

  afterEach(async () => {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("registers a module in the manifest", async () => {
    const directory = await createInitializedProject();

    await expect(registerManifestModule(directory, "nx")).resolves.toBe(
      "added",
    );

    const manifest = await readManifest(directory);

    expect(manifest?.modules).toEqual(["nx"]);
  });

  it("does not register an already installed module twice", async () => {
    const directory = await createInitializedProject();

    await registerManifestModule(directory, "nx");

    await expect(registerManifestModule(directory, "nx")).resolves.toBe(
      "already-installed",
    );

    const manifest = await readManifest(directory);

    expect(manifest?.modules).toEqual(["nx"]);
  });

  it("rejects invalid module identifiers", async () => {
    const directory = await createInitializedProject();

    await expect(
      registerManifestModule(directory, "Invalid Module"),
    ).rejects.toThrow("Invalid module identifier");
  });

  it("requires an initialized project", async () => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-modules-"),
    );

    await expect(
      registerManifestModule(temporaryDirectory, "nx"),
    ).rejects.toThrow('Run "ffk init" first.');
  });

  it("unregisters an existing module", async () => {
    const directory = await createInitializedProject();

    await registerManifestModule(directory, "nx");

    await expect(unregisterManifestModule(directory, "nx")).resolves.toBe(true);

    const manifest = await readManifest(directory);

    expect(manifest?.modules).toEqual([]);
  });

  it("returns false when unregistering a module that is not installed", async () => {
    const directory = await createInitializedProject();

    await expect(unregisterManifestModule(directory, "nx")).resolves.toBe(
      false,
    );
  });

  it("does not modify the manifest when unregistering an absent module", async () => {
    const directory = await createInitializedProject();
    const manifestPath = path.join(directory, ".frontforgekit.json");
    const originalContent = await readFile(manifestPath, "utf8");

    await unregisterManifestModule(directory, "nx");

    await expect(readFile(manifestPath, "utf8")).resolves.toBe(originalContent);
  });
});

/**
 * Tests for Nx installation and workspace configuration detection.
 */

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { detectNxInstallation } from "./detect-nx.js";

describe("detectNxInstallation", () => {
  let temporaryDirectory: string | undefined;

  async function createProject(
    packageJson: Record<string, unknown> | unknown[],
  ): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-nx-detection-"),
    );

    await writeFile(
      path.join(temporaryDirectory, "package.json"),
      `${JSON.stringify(packageJson, null, 2)}\n`,
      "utf8",
    );

    return temporaryDirectory;
  }

  afterEach(async () => {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("detects Nx from devDependencies", async () => {
    const directory = await createProject({
      name: "example",
      devDependencies: { nx: "^24.2.1" },
    });

    await expect(detectNxInstallation(directory)).resolves.toEqual({
      hasNxDependency: true,
      hasNxConfiguration: false,
      isNxInstalled: true,
    });
  });

  it("detects an existing nx.json configuration", async () => {
    const directory = await createProject({ name: "example" });

    await writeFile(
      path.join(directory, "nx.json"),
      '{"$schema":"./node_modules/nx/schemas/nx-schema.json"}\n',
      "utf8",
    );

    await expect(detectNxInstallation(directory)).resolves.toEqual({
      hasNxDependency: false,
      hasNxConfiguration: true,
      isNxInstalled: true,
    });
  });

  it("reports Nx as absent when no dependency or configuration exists", async () => {
    const directory = await createProject({ name: "example" });

    await expect(detectNxInstallation(directory)).resolves.toEqual({
      hasNxDependency: false,
      hasNxConfiguration: false,
      isNxInstalled: false,
    });
  });

  it("detects Nx in optional dependencies", async () => {
    const directory = await createProject({
      name: "example",
      optionalDependencies: { nx: "^24.2.1" },
    });

    const result = await detectNxInstallation(directory);

    expect(result.hasNxDependency).toBe(true);
    expect(result.isNxInstalled).toBe(true);
  });

  it("rejects a package.json that does not contain an object", async () => {
    const directory = await createProject([]);

    await expect(detectNxInstallation(directory)).rejects.toThrow(
      "must contain a JSON object",
    );
  });

  it("rejects malformed package.json content", async () => {
    const directory = await createProject({ name: "example" });

    await writeFile(
      path.join(directory, "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(detectNxInstallation(directory)).rejects.toThrow();
  });
});

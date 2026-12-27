/**
 * Tests for Nx and TypeScript version compatibility.
 */

import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  assertNxTypeScriptCompatibility,
  isNxTypeScriptVersionSupported,
  readTypeScriptVersion,
} from "./typescript-compatibility.js";

describe("isNxTypeScriptVersionSupported", () => {
  it.each(["5.9.0", "5.9.1", "5.10.0", "5.99.99", "6.0.0", "6.1.0", "6.9.99"])(
    "accepts TypeScript %s",
    (version) => {
      expect(isNxTypeScriptVersionSupported(version)).toBe(true);
    },
  );

  it.each([
    "5.8.4",
    "7.0.0",
    "7.1.2",
    "8.0.0",
    "6.0",
    "6.0.0-beta.1",
    "invalid",
  ])("rejects TypeScript %s", (version) => {
    expect(isNxTypeScriptVersionSupported(version)).toBe(false);
  });
});

describe("readTypeScriptVersion", () => {
  let temporaryDirectory: string | undefined;

  async function createProject(version: string): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-typescript-"),
    );

    const packageDirectory = path.join(
      temporaryDirectory,
      "node_modules",
      "typescript",
    );

    await mkdir(packageDirectory, { recursive: true });

    await writeFile(
      path.join(packageDirectory, "package.json"),
      JSON.stringify({ version }),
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

  it("reads the installed TypeScript version", async () => {
    const directory = await createProject("6.0.2");

    await expect(readTypeScriptVersion(directory)).resolves.toBe("6.0.2");
  });

  it("rejects an invalid TypeScript package manifest", async () => {
    const directory = await createProject("6.0.2");

    await writeFile(
      path.join(directory, "node_modules", "typescript", "package.json"),
      "{ invalid json",
      "utf8",
    );

    await expect(readTypeScriptVersion(directory)).rejects.toThrow(
      "contains invalid JSON",
    );
  });

  it("rejects a package manifest without a version", async () => {
    const directory = await createProject("6.0.2");

    await writeFile(
      path.join(directory, "node_modules", "typescript", "package.json"),
      JSON.stringify({ name: "typescript" }),
      "utf8",
    );

    await expect(readTypeScriptVersion(directory)).rejects.toThrow(
      "does not declare a valid version",
    );
  });

  it("reports when TypeScript is not installed", async () => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-typescript-"),
    );

    await expect(readTypeScriptVersion(temporaryDirectory)).rejects.toThrow(
      "TypeScript must be installed",
    );
  });
});

describe("assertNxTypeScriptCompatibility", () => {
  let temporaryDirectory: string | undefined;

  async function createProject(version: string): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-nx-compatibility-"),
    );

    const packageDirectory = path.join(
      temporaryDirectory,
      "node_modules",
      "typescript",
    );

    await mkdir(packageDirectory, { recursive: true });

    await writeFile(
      path.join(packageDirectory, "package.json"),
      JSON.stringify({ version }),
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

  it("accepts a supported TypeScript version", async () => {
    const directory = await createProject("6.0.2");

    await expect(
      assertNxTypeScriptCompatibility(directory),
    ).resolves.toBeUndefined();
  });

  it("rejects an unsupported TypeScript version", async () => {
    const directory = await createProject("7.1.2");

    await expect(assertNxTypeScriptCompatibility(directory)).rejects.toThrow(
      "Nx 24.2.1 does not support the installed TypeScript version 7.1.2.",
    );
  });
});

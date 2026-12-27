import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { detectPackageManager } from "./detect-package-manager.js";

describe("detectPackageManager", () => {
  let temporaryDirectory: string | undefined;

  async function createDirectory(): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-"),
    );

    return temporaryDirectory;
  }

  afterEach(async () => {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("detects pnpm from its lockfile", async () => {
    const directory = await createDirectory();

    await writeFile(path.join(directory, "pnpm-lock.yaml"), "");

    await expect(detectPackageManager(directory)).resolves.toBe("pnpm");
  });

  it("detects npm from its lockfile", async () => {
    const directory = await createDirectory();

    await writeFile(path.join(directory, "package-lock.json"), "{}");

    await expect(detectPackageManager(directory)).resolves.toBe("npm");
  });

  it("detects yarn from its lockfile", async () => {
    const directory = await createDirectory();

    await writeFile(path.join(directory, "yarn.lock"), "");

    await expect(detectPackageManager(directory)).resolves.toBe("yarn");
  });

  it("detects bun from its lockfile", async () => {
    const directory = await createDirectory();

    await writeFile(path.join(directory, "bun.lock"), "");

    await expect(detectPackageManager(directory)).resolves.toBe("bun");
  });

  it("prefers package.json metadata over lockfiles", async () => {
    const directory = await createDirectory();

    await writeFile(path.join(directory, "pnpm-lock.yaml"), "");

    await expect(
      detectPackageManager(directory, {
        packageManager: "npm@11.0.0",
      }),
    ).resolves.toBe("npm");
  });

  it("returns unknown when no manager can be detected", async () => {
    const directory = await createDirectory();

    await expect(detectPackageManager(directory)).resolves.toBe("unknown");
  });
});

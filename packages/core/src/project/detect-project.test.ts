import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { detectProject } from "./detect-project.js";

describe("detectProject", () => {
  let temporaryDirectory: string | undefined;

  async function createProject(): Promise<string> {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "frontforgekit-project-"),
    );

    return temporaryDirectory;
  }

  afterEach(async () => {
    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  it("detects a React project and its tooling", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({
        name: "example-react-app",
        packageManager: "pnpm@12.0.0",
        dependencies: {
          react: "^19.0.0",
        },
      }),
    );

    await writeFile(path.join(directory, "pnpm-lock.yaml"), "");
    await writeFile(path.join(directory, "tsconfig.json"), "{}");

    const project = await detectProject({ rootPath: directory });

    expect(project).toEqual({
      rootPath: directory,
      packageJsonPath: path.join(directory, "package.json"),
      packageName: "example-react-app",
      framework: "react",
      packageManager: "pnpm",
      hasTypeScript: true,
    });
  });

  it("detects an Angular project", async () => {
    const directory = await createProject();

    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({
        name: "example-angular-app",
        dependencies: {
          "@angular/core": "^22.0.0",
        },
      }),
    );

    const project = await detectProject({ rootPath: directory });

    expect(project.framework).toBe("angular");
    expect(project.packageName).toBe("example-angular-app");
  });

  it("fails when package.json does not exist", async () => {
    const directory = await createProject();

    await expect(detectProject({ rootPath: directory })).rejects.toThrow(
      "No package.json found",
    );
  });

  it("fails when package.json contains invalid JSON", async () => {
    const directory = await createProject();

    await writeFile(path.join(directory, "package.json"), "{ invalid");

    await expect(detectProject({ rootPath: directory })).rejects.toThrow(
      "invalid JSON",
    );
  });
});

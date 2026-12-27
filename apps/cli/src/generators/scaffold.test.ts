/**
 * Tests for project name validation and official scaffolding command plans.
 */

import { describe, expect, it } from "vitest";

import {
  createScaffoldPlan,
  getProjectNameError,
  isValidProjectName,
} from "./scaffold.js";

describe("isValidProjectName", () => {
  it.each(["my-app", "frontend", "app123", "my-awesome-project-2"])(
    "accepts valid project name: %s",
    (name) => {
      expect(isValidProjectName(name)).toBe(true);
    },
  );

  it.each([
    "",
    " ",
    "MyApp",
    "my_app",
    "-my-app",
    "my-app-",
    "my--app",
    "../my-app",
    "my app",
    "my.app",
  ])("rejects invalid project name: %s", (name) => {
    expect(isValidProjectName(name)).toBe(false);
  });
});

describe("getProjectNameError", () => {
  it("returns an error when the name is empty", () => {
    expect(getProjectNameError("")).toBe("Project name is required.");
  });

  it("returns an error when the name is invalid", () => {
    expect(getProjectNameError("My App")).toContain("Use lowercase letters");
  });

  it("returns undefined for a valid name", () => {
    expect(getProjectNameError("my-awesome-app")).toBeUndefined();
  });
});

describe("createScaffoldPlan", () => {
  it("creates a React project with pnpm", () => {
    expect(createScaffoldPlan("react", "my-app", "pnpm")).toEqual([
      {
        label: "Creating the React + Vite + TypeScript project...",
        executable: "pnpm",
        args: [
          "dlx",
          "create-vite@latest",
          "my-app",
          "--template",
          "react-ts",
          "--no-interactive",
          "--no-immediate",
        ],
        workingDirectory: "parent",
      },
      {
        label: "Installing dependencies with pnpm...",
        executable: "pnpm",
        args: ["install"],
        workingDirectory: "project",
      },
    ]);
  });

  it("creates a React project with npm", () => {
    expect(createScaffoldPlan("react", "my-app", "npm")).toEqual([
      {
        label: "Creating the React + Vite + TypeScript project...",
        executable: "npx",
        args: [
          "--yes",
          "create-vite@latest",
          "my-app",
          "--template",
          "react-ts",
          "--no-interactive",
          "--no-immediate",
        ],
        workingDirectory: "parent",
      },
      {
        label: "Installing dependencies with npm...",
        executable: "npm",
        args: ["install"],
        workingDirectory: "project",
      },
    ]);
  });

  it("creates an Angular project with pnpm", () => {
    expect(createScaffoldPlan("angular", "my-app", "pnpm")).toEqual([
      {
        label: "Creating the Angular + TypeScript project...",
        executable: "pnpm",
        args: [
          "dlx",
          "@angular/cli@latest",
          "new",
          "my-app",
          "--defaults",
          "--skip-git",
          "--skip-install",
          "--package-manager",
          "pnpm",
        ],
        workingDirectory: "parent",
      },
      {
        label: "Installing dependencies with pnpm...",
        executable: "pnpm",
        args: ["install"],
        workingDirectory: "project",
      },
    ]);
  });

  it("creates an Angular project with npm", () => {
    expect(createScaffoldPlan("angular", "my-app", "npm")).toEqual([
      {
        label: "Creating the Angular + TypeScript project...",
        executable: "npx",
        args: [
          "--yes",
          "@angular/cli@latest",
          "new",
          "my-app",
          "--defaults",
          "--skip-git",
          "--skip-install",
          "--package-manager",
          "npm",
        ],
        workingDirectory: "parent",
      },
      {
        label: "Installing dependencies with npm...",
        executable: "npm",
        args: ["install"],
        workingDirectory: "project",
      },
    ]);
  });
});

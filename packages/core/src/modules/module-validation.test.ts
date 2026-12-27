/**
 * Tests for FrontForgeKit module identifier validation.
 */

import { describe, expect, it } from "vitest";

import {
  getModuleIdError,
  hasDuplicateModules,
  isValidModuleId,
} from "./module-validation.js";

describe("isValidModuleId", () => {
  it.each(["nx", "sonar", "snyk", "end-to-end", "module2"])(
    "accepts valid module identifier: %s",
    (moduleId) => {
      expect(isValidModuleId(moduleId)).toBe(true);
    },
  );

  it.each([
    "",
    " ",
    "Nx",
    "my_module",
    "-module",
    "module-",
    "my--module",
    "../module",
  ])("rejects invalid module identifier: %s", (moduleId) => {
    expect(isValidModuleId(moduleId)).toBe(false);
  });
});

describe("getModuleIdError", () => {
  it("returns an error for an empty identifier", () => {
    expect(getModuleIdError("")).toBe("Module identifier is required.");
  });

  it("returns an error for an invalid identifier", () => {
    expect(getModuleIdError("Invalid Module")).toContain("Use lowercase");
  });

  it("returns undefined for a valid identifier", () => {
    expect(getModuleIdError("nx")).toBeUndefined();
  });
});

describe("hasDuplicateModules", () => {
  it("returns true when identifiers are duplicated", () => {
    expect(hasDuplicateModules(["nx", "sonar", "nx"])).toBe(true);
  });

  it("returns false when identifiers are unique", () => {
    expect(hasDuplicateModules(["nx", "sonar"])).toBe(false);
  });

  it("returns false for an empty collection", () => {
    expect(hasDuplicateModules([])).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { detectFramework } from "./detect-framework.js";

describe("detectFramework", () => {
  it("detects React from production dependencies", () => {
    expect(
      detectFramework({
        dependencies: {
          react: "^19.0.0",
        },
      }),
    ).toBe("react");
  });

  it("detects React from development dependencies", () => {
    expect(
      detectFramework({
        devDependencies: {
          react: "^19.0.0",
        },
      }),
    ).toBe("react");
  });

  it("detects Angular", () => {
    expect(
      detectFramework({
        dependencies: {
          "@angular/core": "^22.0.0",
        },
      }),
    ).toBe("angular");
  });

  it("returns unknown when both frameworks are present", () => {
    expect(
      detectFramework({
        dependencies: {
          react: "^19.0.0",
          "@angular/core": "^22.0.0",
        },
      }),
    ).toBe("unknown");
  });

  it("returns unknown when no supported framework is present", () => {
    expect(
      detectFramework({
        dependencies: {
          express: "^5.0.0",
        },
      }),
    ).toBe("unknown");
  });
});

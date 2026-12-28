import { installAccessibilityModule } from "./accessibility/install-accessibility.js";
import { installCapacitorModule } from "./capacitor/install-capacitor.js";
import { installCIModule } from "./ci/install-ci.js";
import { installCloudflareModule } from "./cloudflare/install-cloudflare.js";
import { installDockerModule } from "./docker/install-docker.js";
import { installE2EModule } from "./e2e/install-e2e.js";
import { installFormattingModule } from "./formatting/install-formatting.js";
import { installGitHooksModule } from "./git-hooks/install-git-hooks.js";
import { installNxModule } from "./nx/install-nx.js";
import { installPerformanceModule } from "./performance/install-performance.js";
import { installSnykModule } from "./snyk/install-snyk.js";
import { installSonarQubeModule } from "./sonarqube/install-sonarqube.js";
import { installTestingModule } from "./testing/install-testing.js";

import type { ModuleDefinition } from "./types.js";

/**
 * Registers all modules available through the FrontForgeKit CLI.
 */
export const MODULE_REGISTRY: readonly ModuleDefinition[] = [
  {
    id: "nx",
    name: "Nx",
    description:
      "Add Nx workspace capabilities, task orchestration and build caching.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installNxModule,
  },
  {
    id: "testing",
    name: "Testing",
    description:
      "Add framework-native unit testing with Vitest and Testing Library.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installTestingModule,
  },
  {
    id: "e2e",
    name: "E2E Testing",
    description: "Add browser-based end-to-end testing with Playwright.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installE2EModule,
  },
  {
    id: "accessibility",
    name: "Accessibility",
    description:
      "Add automated WCAG accessibility audits with axe-core and Playwright.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installAccessibilityModule,
  },
  {
    id: "sonarqube",
    name: "SonarQube",
    description:
      "Add static code analysis with SonarQube Server and SonarQube Cloud.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installSonarQubeModule,
  },
  {
    id: "snyk",
    name: "Snyk",
    description:
      "Add dependency vulnerability scanning and static application security testing.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installSnykModule,
  },
  {
    id: "ci",
    name: "CI",
    description:
      "Add GitHub Actions workflows for linting, typechecking, tests and builds.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installCIModule,
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    description:
      "Configure Cloudflare Workers deployments with the official Cloudflare CLI.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installCloudflareModule,
  },
  {
    id: "capacitor",
    name: "Capacitor",
    description:
      "Add native Android and iOS application projects to React and Angular apps.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installCapacitorModule,
  },
  {
    id: "docker",
    name: "Docker",
    description:
      "Add optimized Docker production images and development Compose workflows.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installDockerModule,
  },
  {
    id: "formatting",
    name: "Formatting",
    description:
      "Add consistent code formatting with Prettier and project-aware ignore rules.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: true,
    install: installFormattingModule,
  },
  {
    id: "performance",
    name: "Performance",
    description:
      "Add production performance audits with Lighthouse CI and local reports.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installPerformanceModule,
  },
  {
    id: "git-hooks",
    name: "Git Hooks",
    description:
      "Add Git commit hooks with Husky and staged-change validation with lint-staged.",
    frameworks: ["react", "angular"],
    packageManagers: ["pnpm", "npm"],
    requiresTypeScript: false,
    install: installGitHooksModule,
  },
];

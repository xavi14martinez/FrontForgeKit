/**
 * Tests Capacitor installation across supported frameworks,
 * package managers and native platforms.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ModuleInstallContext } from "../types.js";
import {
  CAPACITOR_ANDROID_PACKAGE_NAME,
  CAPACITOR_CLI_PACKAGE_NAME,
  CAPACITOR_CONFIGURATION_FILE,
  CAPACITOR_CORE_PACKAGE_NAME,
  CAPACITOR_IOS_PACKAGE_NAME,
  CAPACITOR_VERSION,
} from "./constants.js";

const { execaMock, multiselectMock, textMock } = vi.hoisted(() => ({
  execaMock: vi.fn(),
  multiselectMock: vi.fn(),
  textMock: vi.fn(),
}));

vi.mock("execa", () => ({
  execa: execaMock,
}));

vi.mock("@clack/prompts", () => ({
  multiselect: multiselectMock,
  text: textMock,
}));

import { installCapacitorModule } from "./install-capacitor.js";

interface TestPackageJson {
  name: string;
  version: string;
  private: boolean;
  scripts: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

interface AngularTestProject {
  projectType: string;
  root: string;
  sourceRoot: string;
  architect: {
    build: {
      builder: string;
      options: Record<string, unknown>;
    };
  };
}

interface AngularTestConfiguration {
  version: number;
  projects: Record<string, AngularTestProject>;
}

const DEFAULT_APP_ID = "com.example.capacitor";
const DEFAULT_PLATFORMS = ["android", "ios"];
const ANGULAR_PROJECT_NAME = "capacitor-test-project";

/**
 * Creates a temporary React or Angular project.
 */
async function createProject(
  packageManager: "pnpm" | "npm" = "pnpm",
  framework: "react" | "angular" = "react",
): Promise<ModuleInstallContext> {
  const rootPath = await mkdtemp(
    path.join(os.tmpdir(), "frontforgekit-capacitor-"),
  );

  const packageJsonPath = path.join(rootPath, "package.json");

  const packageJson: TestPackageJson = {
    name: ANGULAR_PROJECT_NAME,
    version: "1.0.0",
    private: true,
    scripts: {
      build: framework === "react" ? "vite build" : "ng build",
    },
  };

  await writeFile(
    packageJsonPath,
    JSON.stringify(packageJson, null, 2),
    "utf8",
  );

  if (framework === "react") {
    await writeFile(
      path.join(rootPath, "index.html"),
      [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '  <meta charset="UTF-8">',
        "  <title>Capacitor Test</title>",
        "</head>",
        '<body><div id="root"></div></body>',
        "</html>",
        "",
      ].join("\n"),
      "utf8",
    );
  } else {
    await mkdir(path.join(rootPath, "src"), { recursive: true });

    await writeFile(
      path.join(rootPath, "src", "index.html"),
      [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '  <meta charset="UTF-8">',
        "  <title>Capacitor Test</title>",
        "</head>",
        "<body><app-root></app-root></body>",
        "</html>",
        "",
      ].join("\n"),
      "utf8",
    );

    const angularConfig: AngularTestConfiguration = {
      version: 1,
      projects: {
        [ANGULAR_PROJECT_NAME]: {
          projectType: "application",
          root: "",
          sourceRoot: "src",
          architect: {
            build: {
              builder: "@angular/build:application",
              options: {
                outputPath: "dist/capacitor-test-project",
                index: "src/index.html",
              },
            },
          },
        },
      },
    };

    await writeFile(
      path.join(rootPath, "angular.json"),
      JSON.stringify(angularConfig, null, 2),
      "utf8",
    );
  }

  return {
    project: {
      rootPath,
      packageJsonPath,
      packageName: packageJson.name,
      framework,
      packageManager,
      hasTypeScript: true,
    },
    packageManager,
  };
}

/**
 * Reads the package manifest from a temporary project.
 */
async function readPackageJson(rootPath: string): Promise<TestPackageJson> {
  const content = await readFile(path.join(rootPath, "package.json"), "utf8");

  return JSON.parse(content) as TestPackageJson;
}

/**
 * Reads a project file as UTF-8 text.
 */
async function readProjectFile(
  rootPath: string,
  fileName: string,
): Promise<string> {
  return readFile(path.join(rootPath, fileName), "utf8");
}

/**
 * Reads the Angular workspace configuration from a temporary project.
 */
async function readAngularConfig(
  rootPath: string,
): Promise<AngularTestConfiguration> {
  const content = await readFile(path.join(rootPath, "angular.json"), "utf8");

  return JSON.parse(content) as AngularTestConfiguration;
}

/**
 * Writes the Angular workspace configuration to a temporary project.
 */
async function writeAngularConfig(
  rootPath: string,
  configuration: AngularTestConfiguration,
): Promise<void> {
  await writeFile(
    path.join(rootPath, "angular.json"),
    JSON.stringify(configuration, null, 2),
    "utf8",
  );
}

describe("installCapacitorModule", () => {
  let contexts: ModuleInstallContext[];

  beforeEach(() => {
    contexts = [];

    vi.clearAllMocks();

    multiselectMock.mockResolvedValue(DEFAULT_PLATFORMS);
    textMock.mockResolvedValue(DEFAULT_APP_ID);

    execaMock.mockImplementation(
      async (command: string, args: string[], options?: { cwd?: string }) => {
        const rootPath = options?.cwd;

        if (
          rootPath &&
          ((command === "pnpm" && args[0] === "add") ||
            (command === "npm" && args[0] === "install"))
        ) {
          const packageJson = await readPackageJson(rootPath);
          const isDevelopmentDependency = args.includes("--save-dev");

          const dependencySection = isDevelopmentDependency
            ? (packageJson.devDependencies ??= {})
            : (packageJson.dependencies ??= {});

          for (const argument of args) {
            if (!argument.startsWith("@capacitor/")) {
              continue;
            }

            const separatorIndex = argument.lastIndexOf("@");

            if (separatorIndex <= 0) {
              continue;
            }

            const packageName = argument.slice(0, separatorIndex);
            const version = argument.slice(separatorIndex + 1);

            dependencySection[packageName] = version;
          }

          await writeFile(
            path.join(rootPath, "package.json"),
            JSON.stringify(packageJson, null, 2),
            "utf8",
          );
        }

        const addIndex = args.indexOf("add");
        const platform = args[addIndex + 1];

        if (
          rootPath &&
          addIndex >= 0 &&
          (platform === "android" || platform === "ios")
        ) {
          await mkdir(path.join(rootPath, platform), {
            recursive: true,
          });
        }

        return {
          exitCode: 0,
          stdout: "",
          stderr: "",
        };
      },
    );
  });

  afterEach(async () => {
    await Promise.all(
      contexts.map(({ project }) =>
        rm(project.rootPath, { recursive: true, force: true }),
      ),
    );
  });

  /**
   * Registers a temporary project for automatic cleanup.
   */
  async function createTrackedProject(
    packageManager: "pnpm" | "npm" = "pnpm",
    framework: "react" | "angular" = "react",
  ): Promise<ModuleInstallContext> {
    const context = await createProject(packageManager, framework);

    contexts.push(context);

    return context;
  }

  it("installs Capacitor with Android and iOS for React using pnpm", async () => {
    const context = await createTrackedProject("pnpm", "react");

    await installCapacitorModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);
    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(packageJson.dependencies).toMatchObject({
      [CAPACITOR_CORE_PACKAGE_NAME]: CAPACITOR_VERSION,
      [CAPACITOR_ANDROID_PACKAGE_NAME]: CAPACITOR_VERSION,
      [CAPACITOR_IOS_PACKAGE_NAME]: CAPACITOR_VERSION,
    });

    expect(packageJson.devDependencies).toMatchObject({
      [CAPACITOR_CLI_PACKAGE_NAME]: CAPACITOR_VERSION,
    });

    expect(configuration).toContain(`appId: "${DEFAULT_APP_ID}"`);
    expect(configuration).toContain('appName: "Capacitor Test Project"');
    expect(configuration).toContain('webDir: "dist"');

    expect(packageJson.scripts).toMatchObject({
      "cap:sync": "npm run build && cap sync",
      "cap:doctor": "cap doctor",
      "cap:open:android": "cap open android",
      "cap:run:android": "cap run android",
      "cap:open:ios": "cap open ios",
      "cap:run:ios": "cap run ios",
    });

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      [
        "add",
        `${CAPACITOR_CORE_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
        `${CAPACITOR_ANDROID_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
        `${CAPACITOR_IOS_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      [
        "add",
        "--save-dev",
        `${CAPACITOR_CLI_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      ["exec", "cap", "add", "android"],
      { cwd: context.project.rootPath, stdio: "inherit" },
    );

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      ["exec", "cap", "add", "ios"],
      { cwd: context.project.rootPath, stdio: "inherit" },
    );
  });

  it("installs only Android for Angular using npm", async () => {
    const context = await createTrackedProject("npm", "angular");

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);
    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(packageJson.dependencies).toMatchObject({
      [CAPACITOR_CORE_PACKAGE_NAME]: CAPACITOR_VERSION,
      [CAPACITOR_ANDROID_PACKAGE_NAME]: CAPACITOR_VERSION,
    });

    expect(packageJson.dependencies).not.toHaveProperty(
      CAPACITOR_IOS_PACKAGE_NAME,
    );

    expect(configuration).toContain(
      'webDir: "dist/capacitor-test-project/browser"',
    );

    expect(packageJson.scripts).toHaveProperty(
      "cap:open:android",
      "cap open android",
    );

    expect(packageJson.scripts).not.toHaveProperty("cap:open:ios");

    expect(execaMock).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        `${CAPACITOR_CORE_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
        `${CAPACITOR_ANDROID_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    expect(execaMock).toHaveBeenCalledWith(
      "npm",
      [
        "install",
        "--save-dev",
        `${CAPACITOR_CLI_PACKAGE_NAME}@${CAPACITOR_VERSION}`,
      ],
      { cwd: context.project.rootPath },
    );

    expect(execaMock).toHaveBeenCalledWith(
      "npm",
      ["exec", "--", "cap", "add", "android"],
      { cwd: context.project.rootPath, stdio: "inherit" },
    );
  });

  it("supports Angular application builders without an explicit outputPath", async () => {
    const context = await createTrackedProject("pnpm", "angular");
    const angularConfig = await readAngularConfig(context.project.rootPath);
    const buildOptions =
      angularConfig.projects[ANGULAR_PROJECT_NAME]?.architect.build.options;

    delete buildOptions?.outputPath;
    delete buildOptions?.index;

    if (buildOptions) {
      buildOptions.browser = "src/main.ts";
    }

    await writeAngularConfig(context.project.rootPath, angularConfig);

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(configuration).toContain(
      'webDir: "dist/capacitor-test-project/browser"',
    );

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      ["exec", "cap", "add", "android"],
      { cwd: context.project.rootPath, stdio: "inherit" },
    );
  });

  it("supports Angular application builders with an outputPath object", async () => {
    const context = await createTrackedProject("pnpm", "angular");
    const angularConfig = await readAngularConfig(context.project.rootPath);
    const buildOptions =
      angularConfig.projects[ANGULAR_PROJECT_NAME]?.architect.build.options;

    if (buildOptions) {
      buildOptions.outputPath = {
        base: "build/mobile",
        browser: "web",
      };
    }

    await writeAngularConfig(context.project.rootPath, angularConfig);

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(configuration).toContain('webDir: "build/mobile/web"');
  });

  it("uses the base output directory when the Angular browser output is empty", async () => {
    const context = await createTrackedProject("pnpm", "angular");
    const angularConfig = await readAngularConfig(context.project.rootPath);
    const buildOptions =
      angularConfig.projects[ANGULAR_PROJECT_NAME]?.architect.build.options;

    if (buildOptions) {
      buildOptions.outputPath = {
        base: "build/mobile",
        browser: "",
      };
    }

    await writeAngularConfig(context.project.rootPath, angularConfig);

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(configuration).toContain('webDir: "build/mobile"');
  });

  it("installs only iOS when that platform is selected", async () => {
    const context = await createTrackedProject("pnpm", "react");

    multiselectMock.mockResolvedValue(["ios"]);

    await installCapacitorModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    expect(packageJson.dependencies).toHaveProperty(
      CAPACITOR_IOS_PACKAGE_NAME,
      CAPACITOR_VERSION,
    );

    expect(packageJson.dependencies).not.toHaveProperty(
      CAPACITOR_ANDROID_PACKAGE_NAME,
    );

    expect(packageJson.scripts).toHaveProperty("cap:open:ios");
    expect(packageJson.scripts).not.toHaveProperty("cap:open:android");

    expect(execaMock).toHaveBeenCalledWith(
      "pnpm",
      ["exec", "cap", "add", "ios"],
      { cwd: context.project.rootPath, stdio: "inherit" },
    );
  });

  it("preserves existing package scripts", async () => {
    const context = await createTrackedProject();

    const packageJson = await readPackageJson(context.project.rootPath);

    packageJson.scripts["cap:sync"] = "custom sync command";
    packageJson.scripts["cap:open:android"] = "custom Android command";

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify(packageJson, null, 2),
      "utf8",
    );

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const updatedPackageJson = await readPackageJson(context.project.rootPath);

    expect(updatedPackageJson.scripts["cap:sync"]).toBe("custom sync command");

    expect(updatedPackageJson.scripts["cap:open:android"]).toBe(
      "custom Android command",
    );

    expect(updatedPackageJson.scripts["cap:doctor"]).toBe("cap doctor");
  });

  it("uses the application identifier entered by the user", async () => {
    const context = await createTrackedProject();

    textMock.mockResolvedValue("com.acme.products.mobile");

    await installCapacitorModule(context);

    const configuration = await readProjectFile(
      context.project.rootPath,
      CAPACITOR_CONFIGURATION_FILE,
    );

    expect(configuration).toContain('appId: "com.acme.products.mobile"');
  });

  it("supports scoped package names when generating the default app identifier", async () => {
    const context = await createTrackedProject();

    const packageJson = await readPackageJson(context.project.rootPath);

    packageJson.name = "@acme/my-mobile-app";

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify(packageJson, null, 2),
      "utf8",
    );

    textMock.mockImplementation(
      async (options: { defaultValue: string }) => options.defaultValue,
    );

    await installCapacitorModule(context);

    expect(textMock).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultValue: "com.frontforgekit.mymobileapp",
      }),
    );
  });

  it("cancels without installing dependencies when platform selection is cancelled", async () => {
    const context = await createTrackedProject();

    multiselectMock.mockResolvedValue(Symbol.for("clack.cancel"));

    await expect(installCapacitorModule(context)).rejects.toThrow(/cancelled/i);

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("cancels without installing dependencies when app identifier entry is cancelled", async () => {
    const context = await createTrackedProject();

    textMock.mockResolvedValue(Symbol.for("clack.cancel"));

    await expect(installCapacitorModule(context)).rejects.toThrow(/cancelled/i);

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid application identifier", async () => {
    const context = await createTrackedProject();

    textMock.mockResolvedValue("invalid-app-id");

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /application identifier/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects an empty platform selection", async () => {
    const context = await createTrackedProject();

    multiselectMock.mockResolvedValue([]);

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /select at least one/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects projects with an existing Capacitor configuration", async () => {
    const context = await createTrackedProject();

    await writeFile(
      path.join(context.project.rootPath, CAPACITOR_CONFIGURATION_FILE),
      "export default {};\n",
      "utf8",
    );

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /already contains.*capacitor/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects projects with an existing selected native platform directory", async () => {
    const context = await createTrackedProject();

    await mkdir(path.join(context.project.rootPath, "android"));

    multiselectMock.mockResolvedValue(["android"]);

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /already contains the "android" directory/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("allows an existing unselected native platform directory", async () => {
    const context = await createTrackedProject();

    await mkdir(path.join(context.project.rootPath, "ios"));

    multiselectMock.mockResolvedValue(["android"]);

    await expect(installCapacitorModule(context)).resolves.toBeUndefined();

    expect(
      await readProjectFile(
        context.project.rootPath,
        CAPACITOR_CONFIGURATION_FILE,
      ),
    ).toContain('webDir: "dist"');
  });

  it("rejects an existing Capacitor dependency from another major version", async () => {
    const context = await createTrackedProject();

    const packageJson = await readPackageJson(context.project.rootPath);

    packageJson.dependencies = {
      [CAPACITOR_CORE_PACKAGE_NAME]: "^8.7.2",
    };

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify(packageJson, null, 2),
      "utf8",
    );

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /requires version 9\.2\.1/i,
    );

    expect(multiselectMock).not.toHaveBeenCalled();
    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects malformed package.json files", async () => {
    const context = await createTrackedProject();

    await writeFile(context.project.packageJsonPath, "{ invalid json", "utf8");

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /invalid json/i,
    );

    expect(multiselectMock).not.toHaveBeenCalled();
    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects projects without a build script", async () => {
    const context = await createTrackedProject();

    const packageJson = await readPackageJson(context.project.rootPath);

    delete packageJson.scripts.build;

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify(packageJson, null, 2),
      "utf8",
    );

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /requires a "build" script/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects an HTML entry point without a head element", async () => {
    const context = await createTrackedProject();

    await writeFile(
      path.join(context.project.rootPath, "index.html"),
      "<html><body></body></html>",
      "utf8",
    );

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /must contain a head element/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects an Angular project with an unsupported build builder", async () => {
    const context = await createTrackedProject("pnpm", "angular");
    const angularConfig = await readAngularConfig(context.project.rootPath);
    const buildTarget =
      angularConfig.projects[ANGULAR_PROJECT_NAME]?.architect.build;

    if (buildTarget) {
      buildTarget.builder = "custom:builder";
    }

    await writeAngularConfig(context.project.rootPath, angularConfig);

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /not supported for automatic Capacitor web directory detection/i,
    );

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects Angular projects without angular.json", async () => {
    const context = await createTrackedProject("pnpm", "angular");

    await rm(path.join(context.project.rootPath, "angular.json"));

    await expect(installCapacitorModule(context)).rejects.toThrow();

    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported frameworks", async () => {
    const context = await createTrackedProject();

    context.project.framework = "unknown" as never;

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /does not support/i,
    );

    expect(multiselectMock).not.toHaveBeenCalled();
    expect(execaMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported package managers", async () => {
    const context = await createTrackedProject();

    context.packageManager = "yarn" as never;

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /not supported/i,
    );

    expect(multiselectMock).not.toHaveBeenCalled();
    expect(execaMock).not.toHaveBeenCalled();
  });

  it("does not install platform packages that are not selected", async () => {
    const context = await createTrackedProject();

    multiselectMock.mockResolvedValue(["android"]);

    await installCapacitorModule(context);

    const packageJson = await readPackageJson(context.project.rootPath);

    expect(packageJson.dependencies).toHaveProperty(
      CAPACITOR_ANDROID_PACKAGE_NAME,
    );

    expect(packageJson.dependencies).not.toHaveProperty(
      CAPACITOR_IOS_PACKAGE_NAME,
    );
  });

  it("does not overwrite an existing package script with a non-string value", async () => {
    const context = await createTrackedProject();

    const packageJson = await readPackageJson(context.project.rootPath);

    packageJson.scripts["cap:sync"] = 123 as unknown as string;

    await writeFile(
      context.project.packageJsonPath,
      JSON.stringify(packageJson, null, 2),
      "utf8",
    );

    await expect(installCapacitorModule(context)).rejects.toThrow(
      /existing "cap:sync" package script must be a string/i,
    );
  });
});

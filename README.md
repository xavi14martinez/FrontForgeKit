# FrontForgeKit

A modular toolkit for production-ready frontend projects.

**Build. Configure. Evolve.**

FrontForgeKit helps developers create frontend projects and progressively add production-ready capabilities without forcing rigid presets or unnecessary migrations.

## Features

- Create React and Angular projects from the command line.
- Initialize FrontForgeKit in existing projects.
- Add independent, composable development modules.
- Detect project frameworks, package managers and TypeScript.
- Preserve existing project configuration.
- Diagnose project foundations with built-in checks.
- Support both npm and pnpm.

## Supported foundations

| Area | Support |
| --- | --- |
| React | Vite + TypeScript |
| Angular | Angular CLI + TypeScript |
| Package managers | npm, pnpm |
| Runtime | Node.js 22.12+ |

## Installation

Install FrontForgeKit globally using npm:

```bash
npm install --global frontforgekit
```

Verify the installation:

```bash
ffk --version
```

## Quick start

### Create a new project

Create a React project:

```bash
ffk create --framework react --package-manager pnpm my-app
```

Or create an Angular project:

```bash
ffk create --framework angular --package-manager npm my-app
```

You can also run the command without arguments to use the interactive prompts:

```bash
ffk create
```

### Initialize an existing project

Navigate to an existing React or Angular project and run:

```bash
ffk init
```

FrontForgeKit detects the project foundation and creates a `.frontforgekit.json` manifest.

### Add modules

List all available modules:

```bash
ffk add --list
```

Install a module:

```bash
ffk add testing
```

You can also run `ffk add` without arguments to select a compatible module interactively.

### Diagnose your project

Inspect the current project:

```bash
ffk doctor
```

FrontForgeKit reports detected project information and potential foundation issues.

## Available modules

FrontForgeKit currently provides 13 independent modules.

| Module | Description |
| --- | --- |
| `nx` | Add Nx workspace capabilities, task orchestration and build caching. |
| `testing` | Add unit testing with Vitest and Testing Library. |
| `e2e` | Add browser-based end-to-end testing with Playwright. |
| `accessibility` | Add automated WCAG accessibility audits with axe-core and Playwright. |
| `sonarqube` | Add static code analysis with SonarQube Server and SonarQube Cloud. |
| `snyk` | Add dependency vulnerability scanning and static application security testing. |
| `ci` | Add GitHub Actions workflows for linting, typechecking, tests and builds. |
| `cloudflare` | Configure Cloudflare Workers deployments. |
| `capacitor` | Add native Android and iOS application projects. |
| `docker` | Add optimized Docker production images and development Compose workflows. |
| `formatting` | Add consistent code formatting with Prettier. |
| `performance` | Add production performance audits with Lighthouse CI. |
| `git-hooks` | Add Git commit hooks with Husky and lint-staged. |

All currently registered modules support React and Angular projects, subject to their individual requirements.

Modules are installed independently. You choose which capabilities your project needs.

## Project manifest

FrontForgeKit uses a `.frontforgekit.json` file to keep track of project metadata and installed modules.

The manifest records information such as:

- Manifest schema version.
- Detected framework.
- Package manager.
- Installed FrontForgeKit modules.

It complements your existing project configuration rather than replacing it.

## CLI reference

| Command | Description |
| --- | --- |
| `ffk create` | Create a new React or Angular project. |
| `ffk init` | Initialize FrontForgeKit in an existing project. |
| `ffk add` | Install a module in the current project. |
| `ffk add --list` | List available modules. |
| `ffk doctor` | Diagnose the current project. |
| `ffk --help` | Display CLI help. |
| `ffk --version` | Display the installed version. |

### Create options

| Option | Description |
| --- | --- |
| `-f, --framework` | Select `react` or `angular`. |
| `-p, --package-manager` | Select `pnpm` or `npm`. |

## Development

### Requirements

- Node.js 22.12 or newer.
- pnpm 12 or newer.

### Clone the repository

```bash
git clone https://github.com/xavi14martinez/FrontForgeKit.git
cd FrontForgeKit
```

### Install dependencies

```bash
pnpm install
```

### Available scripts

| Command | Description |
| --- | --- |
| `pnpm check` | Run linting, typechecking, tests and production builds. |
| `pnpm lint` | Run Oxlint. |
| `pnpm typecheck` | Run TypeScript checks. |
| `pnpm test` | Run the test suite. |
| `pnpm test:watch` | Run tests in watch mode. |
| `pnpm build` | Build the Core package and CLI. |
| `pnpm clean` | Remove generated build artifacts. |

Run the complete validation suite before submitting changes:

```bash
pnpm check
```

## Architecture

FrontForgeKit is organized as a pnpm monorepo.

```text
FrontForgeKit/
├── apps/
│   └── cli/
│       ├── scripts/
│       └── src/
│           ├── commands/
│           ├── generators/
│           └── modules/
├── packages/
│   └── core/
├── .github/
│   └── workflows/
├── package.json
├── pnpm-workspace.yaml
└── vitest.config.ts
```

- **CLI:** Provides the `ffk` command and user-facing workflows.
- **Core:** Contains project detection, manifest management and diagnostic utilities.
- **Modules:** Provide independent capabilities that can be added to supported projects.

## Design principles

- **Modularity:** Add only the capabilities your project needs.
- **Compatibility:** Respect existing project foundations and configurations.
- **Consistency:** Use shared conventions and predictable workflows.
- **Transparency:** Keep project metadata explicit and easy to inspect.
- **Extensibility:** Make it possible to introduce new frameworks and modules over time.

## Contributing

Contributions, bug reports and feature requests are welcome.

Please open an issue before submitting major changes so that proposed improvements can be discussed.

## License

FrontForgeKit is released under the [MIT License](LICENSE).

## Links

- [npm package](https://www.npmjs.com/package/frontforgekit)
- [GitHub repository](https://github.com/xavi14martinez/FrontForgeKit)
- [Issue tracker](https://github.com/xavi14martinez/FrontForgeKit/issues)
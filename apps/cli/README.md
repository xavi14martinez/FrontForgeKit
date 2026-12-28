
# FrontForgeKit

A modular toolkit for production-ready frontend projects.

**Build. Configure. Evolve.**

FrontForgeKit helps developers create frontend projects and progressively add production-ready capabilities without forcing rigid presets or unnecessary migrations.

## Requirements

- Node.js 22.12 or newer.
- npm or pnpm.

## Installation

```bash
npm install --global frontforgekit
```

Verify the installation:

```bash
ffk --version
ffk --help
```

## Commands

### Create a project

```bash
ffk create
```

Create a new frontend project using the supported React or Angular foundations.

### Initialize an existing project

```bash
ffk init
```

Initialize FrontForgeKit metadata in an existing project.

### Add a module

```bash
ffk add
```

Interactively select a module to add to the current project.

### Diagnose a project

```bash
ffk doctor
```

Inspect the project configuration and report detected issues.

## Available modules

- Nx
- Testing
- E2E testing
- Accessibility
- SonarQube
- Snyk
- CI
- Cloudflare
- Capacitor
- Docker
- Formatting
- Performance
- Git Hooks

Modules are independently configurable and preserve existing project configuration whenever possible.

## Supported foundations

| Area | Support |
| --- | --- |
| React | Vite + TypeScript |
| Angular | Angular CLI + TypeScript |
| Package managers | npm, pnpm |
| Runtime | Node.js 22.12+ |

## Documentation

Source code and development information:

https://github.com/xavi14martinez/FrontForgeKit

## License

MIT

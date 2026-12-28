# Contributing to FrontForgeKit

Thank you for your interest in contributing to FrontForgeKit!

Contributions of all kinds are welcome, including bug reports, feature requests, documentation improvements, tests, and code contributions.

## Before contributing

For major changes or new features, please open an issue first to discuss the proposed approach. This helps ensure that the contribution aligns with the project's goals and architecture.

For small fixes and documentation improvements, you can open a pull request directly.

## Development requirements

Before getting started, make sure you have the following installed:

- **Node.js:** 22.12 or newer.
- **pnpm:** 12 or newer.
- **Git:** A recent version.

## Getting started

1. Fork the repository.
2. Clone your fork:

   ```bash
   git clone https://github.com/<your-username>/FrontForgeKit.git
   cd FrontForgeKit
   ```

3. Install dependencies:

   ```bash
   pnpm install
   ```

4. Verify that the project is working correctly:

   ```bash
   pnpm check
   ```

## Development workflow

1. Create a branch from `main`:

   ```bash
   git checkout -b feature/your-feature-name
   ```

2. Make your changes.
3. Add or update tests when changing functionality.
4. Run the complete validation suite:

   ```bash
   pnpm check
   ```

5. Commit your changes and open a pull request against `main`.

## Code standards

Please follow these guidelines when contributing:

- Use TypeScript for application and library code.
- Follow the existing project architecture and conventions.
- Keep modules independent and composable.
- Avoid unnecessary dependencies.
- Preserve compatibility with supported frameworks and package managers.
- Include tests for new functionality and regression fixes.
- Write code comments and documentation in English.
- Do not introduce lint, type-checking, test, or build warnings.
- Avoid unrelated changes in your pull request.

## Adding or modifying modules

FrontForgeKit is designed around independent modules that extend existing frontend projects.

When adding or modifying a module:

- Follow the existing module definition and registration patterns.
- Declare framework and package manager compatibility accurately.
- Respect existing project configuration.
- Avoid forcing unnecessary migrations or replacing user configuration.
- Ensure installation failures are handled appropriately.
- Add tests covering compatibility and installation behaviour.
- Update the README when the available functionality changes.

## Validation

Before submitting a pull request, run:

```bash
pnpm check
```

This command runs:

- Linting.
- Type checking.
- Automated tests.
- Production builds.

All checks must pass before a contribution is considered ready for review.

## Pull requests

When opening a pull request:

- Use a clear and descriptive title.
- Explain what the change does and why it is needed.
- Reference any related issues.
- Include relevant test results.
- Mention any breaking changes or additional configuration requirements.

Keep pull requests focused on a single feature, fix, or improvement whenever possible.

## Reporting bugs

When reporting a bug, please include:

- A clear description of the problem.
- Steps to reproduce it.
- Expected and actual behaviour.
- Node.js and package manager versions.
- Framework and project details, when relevant.
- Relevant error messages or logs.

## Feature requests

Feature requests should describe:

- The problem you want to solve.
- The proposed functionality.
- Why it would be useful.
- Any relevant framework or tooling considerations.

## Code of conduct

Be respectful, constructive, and considerate when interacting with other contributors.

Harassment, discrimination, personal attacks, and disrespectful behaviour are not acceptable.

## License

By contributing to FrontForgeKit, you agree that your contributions will be licensed under the [MIT License](LICENSE).
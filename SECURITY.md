# Security Policy

## Supported versions

Security updates are provided for the latest published version of FrontForgeKit.

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No |

Users are encouraged to upgrade to the latest version before reporting a security issue.

## Reporting a vulnerability

If you discover a security vulnerability in FrontForgeKit, please report it responsibly.

**Do not disclose security vulnerabilities through public GitHub issues, discussions, or pull requests.**

Instead, use [GitHub's private vulnerability reporting](https://github.com/xavi14martinez/FrontForgeKit/security/advisories/new) to submit a report.

Please include as much of the following information as possible:

- A description of the vulnerability.
- The affected FrontForgeKit version.
- The affected component, module, or command.
- Steps to reproduce the issue.
- Potential impact and attack scenarios.
- Any suggested mitigation or fix.

If you cannot submit a private report, contact the repository maintainer through GitHub to arrange a private disclosure channel. Do not share exploit details publicly.

## What to expect

After receiving a vulnerability report, the maintainer will:

1. Review and assess the reported issue.
2. Investigate its impact and affected versions.
3. Work on a fix or mitigation when necessary.
4. Coordinate responsible disclosure with the reporter.
5. Publish a security update and advisory when appropriate.

Please allow reasonable time for investigation and remediation before making vulnerability details public.

## Scope

This policy covers security vulnerabilities affecting:

- The FrontForgeKit CLI (`ffk`).
- The internal Core package.
- Official FrontForgeKit modules and generators.
- Dependencies and generated project configuration when introduced or configured by FrontForgeKit.

Vulnerabilities in third-party tools or frameworks should generally be reported to their respective maintainers, unless FrontForgeKit introduces or significantly contributes to the issue.

## Responsible disclosure

We appreciate the work of security researchers who help keep FrontForgeKit and its users safe.

Please act in good faith, avoid accessing or modifying data that does not belong to you, and do not disrupt services or users while investigating potential vulnerabilities.
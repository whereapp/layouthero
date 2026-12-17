# Contributing to LayoutHero

Thank you for helping build an open, interoperable design workspace.

## Before you start

LayoutHero is in the planning stage. The first priority is a small working editor with a shared document model and validated commands. Read the [roadmap](ROADMAP.md) and [architecture](ARCHITECTURE.md). Open an issue before a major architectural change or new integration, and check existing issues to avoid duplication.

## Contribution workflow

1. Fork the repository and create a focused branch from main.
2. Describe the problem, proposed solution and acceptance criteria.
3. Make the smallest coherent change and update relevant documentation.
4. Run the checks available in the repository; report the commands and actual outcomes. Run `pnpm test` and `cargo test --locked --workspace --all-targets` from the repository root. See [README.md](README.md#development) for setup and build commands.
5. Open a pull request, link any relevant issue and describe limitations.

For UI changes, include screenshots or a short recording when a runnable UI exists. For document changes, include migration and round-trip tests. For MCP/provider changes, test error handling and permissions with mocks; real API keys must never be required by CI.

## What to contribute first

- Document model and command API proposals.
- A comparison of reusable editor engines, including licenses and text/layout fidelity.
- Accessible editor UX and design-system specifications.
- Small reproducible fixtures and test cases.
- Documentation corrections and interoperability research.

Submit original changes under AGPL-3.0-only and confirm you have authority to do so. You retain your copyright. For outside code, maintainers must verify provenance and separately document any rights needed for alternative commercial licensing before merging. See [licensing](LICENSING.md). Disclose relevant upstream code and attribution. AI-assisted contributions are welcome when the contributor understands, reviews and validates them.

Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

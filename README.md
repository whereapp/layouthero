# LayoutHero

**An open-source design workspace for humans and AI.**

[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](LICENSE)

LayoutHero aims to make professional interface design accessible to everyone through editable layouts, an open design model, provider-independent AI, and the Model Context Protocol (MCP).

> **Project status: pre-alpha / planning.** This repository currently contains the product and engineering specifications, not a working editor or plugin. No runtime, hosted demo, or release is available yet. Features below are planned.

## Project tracking

**[Master delivery tracker (#2)](https://github.com/whereapp/layouthero/issues/2)** is the single live progress board for the 60 production work packages, 12 native M0 proof slices, and 42 competitive acceptance slices. Start there for current milestone, blockers, next work and evidence. [Tracking and execution rules](PROJECT-TRACKER.md) explain the workflow; do not maintain a second status list.

## Why LayoutHero?

Designers, developers and AI agents should be able to work on the same structured project without being locked into a proprietary AI provider. Instead of producing flat screenshots, LayoutHero aims to generate and modify real design elements, components, tokens and responsive layout rules.

## Product direction

| Area | Planned capability |
| --- | --- |
| Web studio | Visual editor, canvas, layers, inspector and AI assistant |
| Shared layout model | Tool-independent document, components, tokens and constraints |
| AI | Bring your own provider, compatible endpoints and local models |
| MCP | A server for external agents and a client for external integrations |
| Figma and Penpot | Thin adapters to translate supported layout operations |
| Design-to-code | Semantic HTML/CSS and React export, with explicit limitations |
| Quality | Deterministic layout checks, accessibility checks and design review |
| Self-hosting | Open deployment instructions and local ownership of project data |
| Native apps | Desktop and tablet/mobile experiences after the web foundation |

## First milestone

Create an editable frame with text and layout constraints in a web editor, persist it, modify it via a validated MCP command, preview and undo the change, then export it. The initial workflow must work without paid AI access.

## Production implementation plan

[Production Master Plan V3.1](docs/production-plan/README.md) is the consolidated implementation baseline: scope, UX/UI, component contracts, all 65 screen mappings, technical decisions, AI/MCP, security, and dependency-ordered backlog. Start at M0. The V3 design reference remains a prototype; the new plan is not a running editor.

## Production design reference V3.1

[Open the V3.1 visual reference](design/master-design-v3.1/README.md): 65 base screen routes, 69 named component specimens and 72 scenario states. This supersedes V3 for the revised shell and additional visual details; no functional runtime is included.

## Design reference

[Master Design V3 — Cloud Studio](design/master-design-v3/README.md) contains the approved visual direction, 65 offline route mockups, screen contracts and semantic tokens. It is an interactive design reference, not the production editor or a hosted demo.

## Getting involved

There is no application to install yet. To inspect the current specifications:

```sh
git clone https://github.com/whereapp/layouthero.git
cd layouthero
```

- [Roadmap and acceptance criteria](ROADMAP.md)
- [Proposed architecture](ARCHITECTURE.md)
- [Web editor UX specification](docs/editor-ux.md)
- [MCP and AI integration design](docs/integrations.md)
- [Contributing guide](CONTRIBUTING.md)
- [Instructions for coding agents](AGENTS.md)
- [Security policy](SECURITY.md)
- [Governance](GOVERNANCE.md)
- [Changelog](CHANGELOG.md)

Use [GitHub Issues](https://github.com/whereapp/layouthero/issues) to propose improvements or discuss architecture before large changes. See the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development

Two workspaces are maintained in this repository:

| Workspace | Location | Language | Package manager |
|---|---|---|---|
| TypeScript workspace | `apps/web/`, `packages/core/`, `packages/renderer/` | TypeScript / React / Vite | pnpm |
| Native engine | `benchmarks/native/` | Rust / Cargo | cargo |

### TypeScript workspace

Use Node.js 22 and pnpm 9.15.0. Run these commands from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run build
pnpm --filter web run dev
```

The workspace typecheck and unit tests cover the web app, core and renderer. The production build creates the web app bundle.

### Native engine (`benchmarks/native/`)

The Rust toolchain is pinned in `rust-toolchain.toml`. Run these commands from the repository root.

```sh
cargo check --locked --workspace     # typecheck
cargo clippy --locked --workspace --all-targets  # lints
cargo test --locked --workspace --all-targets    # unit tests
cargo build --locked --workspace --release       # release build
rustup target add wasm32-unknown-unknown
cargo build --locked --target wasm32-unknown-unknown -p lh-core -p lh-layout -p lh-text -p lh-render --release  # WASM
```

CI runs the workspace installation, typecheck, unit tests and web production build on pushes and PRs to `main`, alongside Rust formatting, Clippy, tests, WASM build and audit.

## License

Copyright (c) 2026 whereapp. LayoutHero is licensed under the [GNU Affero General Public License v3.0 only](LICENSE). See [scope, legacy MIT rights and commercial licensing](LICENSING.md). Third-party integrations and dependencies retain their respective licenses; compatibility and attribution must be reviewed before adoption. LayoutHero is an independent project and is not affiliated with Figma, Penpot or OpenAI.

### Native engine proposal (M0, not approved for production)

[LayoutHero Native Engine 1.0 master proposal](docs/native-engine/README.md) defines the owned Rust core and native clients, with the original 60-task plan preserved. [ADR-0002](docs/adr/0002-native-engine-direction.md) is a proposed alternative; the existing OpenPencil evidence and production gate are unchanged until owner review and native M0 validation.

## Competitive implementation proposal

[Competitive Advantage & Delivery Plan V1.0](docs/competitive/README.md) adds dated first-party competitor research, 42 measurable acceptance slices mapped to the original backlog, a 24-brief comparison corpus, and an open-source business hypothesis. It is planning only: no new product/benchmark results, no production or release approval.

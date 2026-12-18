# M4-04 Evidence — Figma/Penpot Adapter Feasibility

**Backlog Item:** `M4-04` — Figma/Penpot adapter feasibility.
**Stage:** M4.
**Depends:** `M2-06` (Layout and library gate — complete).
**Status:** Complete (feasibility spike, no production adapter code).

## Scope

This is a research spike per backlog acceptance: "Host APIs, license, version, supported mapping and fixture spike; no full compatibility claims." No adapter code is shipped. A production adapter requires maintainer approval and a separate implementation task.

## Figma Plugin API Analysis

| Aspect | Finding |
|--------|---------|
| API | Figma Plugin API (REST + browser-based plugin sandbox) |
| Auth | OAuth 2.0, personal access tokens |
| Transport | HTTPS to figma.com (not loopback) |
| Supported nodes | FRAME, RECTANGLE, ELLIPSE, TEXT, INSTANCE, COMPONENT_SET, GROUP, VECTOR, BOOLEAN_OPERATION |
| Layout | Auto Layout (vertical/horizontal), padding, gap, align, resize mode (fixed/fill/hug equivalent via constraints) |
| Tokens | Figma Variables (local + library), color, number, string, boolean types |
| Components | Main component + instances, variant properties, overrides |
| Export | PNG, JPG, SVG, PDF; CSS code copy (manual, not API) |
| Licensing | Figma plugin SDK MIT; Figma data is user-owned |
| SSRF / sandbox | Plugin runs in iframe sandbox; no arbitrary network to private IPs by default |
| Gap vs LayoutHero | Wrap/Grid layout not natively supported; text path/boolean ops limited; no arbitrary code execution |

## Penpot API Analysis

| Aspect | Finding |
|--------|---------|
| API | Penpot Open API (REST), self-hostable |
| Auth | JWT, API tokens, OAuth |
| Transport | HTTPS to self-hosted instance or cloud.penpot.app |
| Supported nodes | Board (frame), Rectangle, Ellipse, Text, Component, Instance, Group, Vector |
| Layout | Flex Layout (vertical/horizontal), padding, gap, align, wrap |
| Tokens | Design Tokens (colors, spacing, typography, radius, shadows) |
| Components | Components + instances, variants, overrides |
| Export | SVG, PNG; CSS via inspect mode |
| Licensing | AGPL-3.0 (server), MPL-2.0 (client) — compatible with LayoutHero AGPL-3.0-only |
| SSRF / sandbox | Self-hosted; instance controls outbound network |
| Gap vs LayoutHero | Grid not natively supported; no text-on-path; limited boolean ops |

## Mapping Table (LayoutHero → Host)

| LayoutHero Concept | Figma | Penpot |
|--------------------|-------|--------|
| Node kind: frame/group | FRAME / GROUP | Board / Group |
| Node kind: rect/ellipse | RECTANGLE / ELLIPSE | Rectangle / Ellipse |
| Node kind: text | TEXT | Text |
| Node kind: image | (image fill) | Image fill |
| Node kind: instance | INSTANCE | Instance |
| Layout: row | Auto Layout vertical | Flex Layout row |
| Layout: column | Auto Layout horizontal | Flex Layout column |
| Layout: none | Absolute position | Absolute position |
| Layout: wrap/grid | Not supported | Not supported |
| Sizing: fixed | Fixed width/height | Fixed |
| Sizing: fill | Fill container | Fill container |
| Sizing: hug | Hug contents | Hug contents |
| Tokens: color | Color Variable | Color Token |
| Tokens: spacing | Number Variable | Spacing Token |
| Components | Main component + instance | Component + instance |
| Variants | Variant properties | Variants |

## Unsupported / Partial Fidelity

- `wrap` / `grid` layout kinds — no native equivalent in either host → exported as absolute-positioned blocks with diagnostic warning
- Text on path, boolean operations — limited/unsupported
- Arbitrary code execution — explicitly denied (security requirement)
- Full round-trip fidelity — not claimed; import/export reports loss of fidelity

## Recommendation

1. **Do not ship a production adapter in M4.** M4-04 is a feasibility spike only.
2. **Penpot is the preferred first host** — AGPL-3.0 server license aligns with LayoutHero AGPL-3.0-only; self-hostable; open API; flex layout maps well.
3. **Figma as secondary** — larger user base, but proprietary, sandboxed, more mapping gaps (no wrap/grid).
4. **Adapter implementation** should be a separate task (post-M4), using official host SDKs, scoped auth, and explicit fidelity-loss diagnostics.

## Verification

No code tests — this is a documentation spike. Full workspace validation remains green:

```
pnpm run typecheck  — 0 errors (14 workspaces)
pnpm test           — all pass
pnpm run build      — OK
cargo test          — all Rust tests pass
```

## Next

M4-05 (Local developer CLI audit/export) — implementation task, depends on M4-01 + M4-02.

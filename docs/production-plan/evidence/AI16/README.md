# AI16 Evidence — Projekt do istniejącego kodu (project to existing code)

- **Card:** AI16 · M6-06 · P1 · Beta · **Wymaga:** DS15
- **Base SHA:** `1c6f46b` (AI15 committed on top of `ce0ff89`)
- **Scope implemented:** `projectToCode` in `@layouthero/handoff` extracts design component indications from `component_ref` instances (`extractDesignComponentUsages`), maps them to existing repository components through the existing C6-04 `buildMappingManifest` (read permission, path/export/prop validation, commit/ref freshness), detects target repository conventions (`detectRepoConventions`: `tsconfig.json` path aliases, quote style, semicolons, `.js` import extension), parses the repository component's prop contract (`parseComponentPropContract`), and generates a scoped `HandoffProposal`/unified patch through existing `createHandoffProposal`/`generateUnifiedPatch`. Generated code imports and calls the existing repository component (no second implementation file is created). Missing required props, unknown props, invalid prop values, unreadable target/page or unverified prop contracts stop before any file, patch or write is produced.
- **Files:**
  - `packages/handoff/src/projectToCode.ts`
  - `packages/handoff/src/index.ts`
  - `packages/handoff/src/ai16.test.ts`

## Test inputs (synthetic trial repository, no network)

Temporary directory created with `fs.mkdtempSync` in the test; no network or real user code:

- `tsconfig.json`: `target ES2022`, `module ES2022`, `moduleResolution bundler`, `strict: true`, `noEmit: true`, `paths: { "@/*": ["./src/*"] }`.
- `src/components/Button.ts` (existing component):
  - `export interface ButtonProps { label: string; variant?: 'primary' | 'secondary'; }`
  - `export function Button(props: ButtonProps): string` returning `<button data-variant="...">...</button>`.
- `src/lib/labels.ts`: `export const appName = 'Trial app';`.
- `src/App.ts` before: `import { appName } from '@/lib/labels';` plus `renderApp(): string`.
- Design document `doc-ai16`, page `page-1`, root frame `page-frame` with instance node `btn-instance` (`kind: "instance"`, `component_ref: "cmp-button"`, overrides `{ label: "Save", variant: "primary" }`); component definition `cmp-button` named `Button`.
- Mapping record: `designId: "cmp-button"`, `path: "src/components/Button.ts"`, `exportName: "Button"`, `props: ["label","variant"]`, `commit: "abc123"`, `ref: "main"`. Repository read access is bound to `{ ref: "main", commit: "abc123" }`; permission gate has scope `repo:read`.
- Compiler used for build check: repository `packages/handoff/node_modules/.bin/tsc` version `7.0.2`.

## Odbiór — expected vs actual

**Expected:** in a trial application use the existing Button instead of a second implementation; check the build.

**Actual (`AI16 — uses the existing Button instead of a second implementation and the generated patch compiles`):**
- Extracted usage: `{ usage_id: "btn-instance", design_id: "cmp-button", props: { label: "Save", variant: "primary" } }`.
- Result `ok: true`, `schema: "layouthero.project-to-code.v1"`, `reused_existing_components: ["src/components/Button.ts#Button"]`, `created_component_files: []`.
- Resolved component: `export_name: "Button"`, `repository_path: "src/components/Button.ts"`, `import_specifier: "@/components/Button"`, `required_props: ["label"]`, `received_props: ["label","variant"]`.
- Detected conventions: `{ quote_style: "'", semicolons: true, path_alias: { prefix: "@/", replacement: "src/" }, import_extension: "" }`.
- Files changed: exactly one file `src/App.ts` (`before` equals the original trial app content; no file in `components/Button`). Generated `after` includes:
  - `import { Button } from '@/components/Button';`
  - `return [Button({ label: 'Save', variant: 'primary' })].join("");`
  - does not contain `function Button(`.
- Patch/proposal: patch starts with `diff --git a/src/App.ts b/src/App.ts`, contains `+import { Button } from '@/components/Button';` and `+export function renderDesignPage(): string {`; `proposal.files.length === 1`; `proposal.patchDigest === result.patch_digest`; `commitMessage: "AI16: use existing Button"`.
- Build check: after writing `files[0].after` to the trial app `src/App.ts`, ran `tsc -p <tmp>/tsconfig.json --noEmit` with `cwd` at the trial app; exit status `0`, output `""` (no diagnostics). Existing `src/components/Button.ts` still exists with its original source.

## Próba negatywna — expected vs actual

**Expected:** a missing required parameter stops the change before writing.

**Actual (`AI16 — stops the change before any write when a required component prop is missing`):**
- Design instance `btn-missing` with overrides `{ variant: "primary" }` (no `label`):
  - result `ok: false`, `code: "MISSING_REQUIRED_PROP"`, `written: false`, `files: []`, `patch: null`;
  - `details: { missing: [{ usage_id: "btn-missing", design_id: "cmp-button", export_name: "Button", prop: "label" }] }`;
  - message: `"Missing required component prop(s): Button.label. Change stopped before any write."`;
  - trial app `src/App.ts` on disk is unchanged.
- Partly valid design (`btn-instance` complete + `btn-missing` incomplete): as a whole still blocked with `MISSING_REQUIRED_PROP`, `files: []`, and `src/App.ts` unchanged on disk.

## Commands run and real output

```
$ pnpm --filter @layouthero/handoff lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/handoff test -- src/ai16.test.ts
 ✓ src/ai16.test.ts (2 tests) 494ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

## Limitations and open gates

- **DS15 (Spójność z kodem) is OPEN:** the card requires DS15; library component-version contract comparison is not implemented in this tree. AI16 uses the existing C6-04 mapping validation (`buildMappingManifest`) and repo source prop parsing instead. Component contract drift over component-library versions remains OPEN.
- `projectToCode` returns a patch/proposal; it does not execute Git operations or write files itself. Writing/applying the patch is the responsibility of the existing handoff flow (`executeScopedHandoff` / explicit approval) and is not exercised here (the test writes the proposed file into the temporary app only for the compile check).
- Generated page code is a deterministic TypeScript function call into existing component functions (`Button({...})`), not React/JSX/Vue template generation; framework-specific templates, imports of hooks/styles and multi-file component trees are OPEN.
- Required/optional props are parsed from simple exported function signatures and `interface`/`type` object bodies; advanced TypeScript types (generics, intersections, mapped types) are not resolved and fail closed with `PROP_CONTRACT_UNVERIFIED` where parsing returns `null`.
- No UI for selecting target repo/components or reviewing the patch, and no maintainer sign-off for M6-06, are included (OPEN).

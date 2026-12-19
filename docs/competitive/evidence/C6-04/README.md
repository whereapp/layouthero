# C6-04 — Real component mapping and scoped Git handoff

Status: automated gate complete with a throwaway fixture repository. No real GitHub PR or push was executed. No tag, release, or beta claim is made.

## Scope

- Component mapping (M6-06 view 63): stable design IDs mapped to repository path/export/props with recorded commit/ref and validation status (`valid`, `stale`, `missing`, `ambiguous`).
- Read permission check (scope `repo:read`) runs before any repository read; denied requests return a blocked manifest with no mapping data and zero repository reads.
- Unmapped design IDs are listed explicitly (`unmappedIds`). Missing path, missing export, ambiguous symbol, duplicate mapping candidates, missing props and outdated commit/ref are flagged.
- The mapper is read-only: it never rewrites repository files or Git state.
- Scoped Git handoff (M6-06 view 65): deterministic unified diff generation, explicit approval bound to patch digest/target branch/base commit, and execution that blocks on permission denied, unapproved diff, tests not run, tests failed, branch conflict and human changes.
- No unauthorized push: push requires explicit request, approval `pushAuthorized`, and scope `git:push`. PR status is verified or reported as failed.

## Code

- `packages/handoff/src/mapping.ts` — component mapping manifest, permission gate, read-only repository access, export/props parser.
- `packages/handoff/src/gitHandoff.ts` — proposal/patch generation, approval binding, blocking checks, local Git port, PR status verification.
- `packages/handoff/src/permissionTypes.ts` — shared read-permission decision type.
- `packages/handoff/src/index.ts` — exports.
- Tests: `packages/handoff/src/c6-04.test.ts`.

## Mapping evidence (real results)

Generated into `mapping-manifest.json` from the temp fixture repository (`main` at `0b062c1bf1faab8d9b145dd60dd2c59bfb293bc8`, first commit `954625574eb6882499a292b15138a4fa3a3b1613`):

- Design IDs: 9; mapped: 8; unmapped: 1 (design.unmapped).
- Valid: 2 (design.button, design.card-barrel).
- Stale: 2 (design.card-stale, design.missing-prop).
- Missing: 2 (design.legacy, design.ghost-export).
- Ambiguous: 2 (design.ambiguous-export, design.dup).
- Permission denied probe: blocked, exposed=false, repository reads=0, ref/commit reads=0.
- Repository unchanged after mapping: yes (file contents identical, git worktree clean, `main` unchanged).

## Patch and CI proof (real results)

Generated into `patch-and-ci-proof.json` from the temp fixture repository and cleaned up after tests:

- Base test run (`node --test test/button.test.mjs`): exit 0, tests 1, pass 1, fail 0.
- Preflight patched test run in a temp clone (`node --test test/button.test.mjs`): exit 0, tests 2, pass 2, fail 0.
- Applied handoff: status=applied, branch=`handoff/c6-04-button-size`, base=0b062c1bf1faab8d9b145dd60dd2c59bfb293bc8, head=1d57ffd074fbfbacbd4222cb58b63d4196e81ab6; applied files: src/components/Button.ts, test/button.test.mjs.
- Post-apply test run on the approved branch (`node --test test/button.test.mjs`): exit 0, tests 2, pass 2, fail 0.
- Branch and repository checks: current branch `handoff/c6-04-button-size`; `main` unchanged=yes; worktree clean=yes; pushed=no.
- Blocking checks: permission denied=PERMISSION_DENIED; approval required=APPROVAL_REQUIRED; approval mismatch=APPROVAL_MISMATCH; tests not run=TESTS_NOT_RUN; tests failed=TESTS_FAILED; branch conflict (target exists)=BRANCH_CONFLICT; branch conflict (base branch)=BRANCH_CONFLICT; human changes=WOULD_OVERWRITE_HUMAN_CHANGES (human content preserved=yes); unauthorized push=PUSH_NOT_AUTHORIZED (push calls=0); push scope denied=PERMISSION_DENIED (push calls=0).
- PR status: local port verified=no, reported failure=yes; stub open PR verified=yes; thrown provider reported failure=yes.

## Evidence files

- `docs/competitive/evidence/C6-04/mapping-manifest.json`
- `docs/competitive/evidence/C6-04/patch-and-ci-proof.json`
- `docs/competitive/evidence/C6-04/README.md`

## Commands

`pnpm --filter @layouthero/handoff run test`
`pnpm --filter @layouthero/handoff run lint`

## Known limits

- No real GitHub PR, remote, or push was executed. The local Git port has no PR provider and reports the PR status check as failed; verification success was exercised with a stub provider only.
- The fixture repository is a throwaway React-like fixture created under `os.tmpdir()` and cleaned up after the tests. It is not the LayoutHero repository and not a production React application.
- Tests in the fixture run with `node --test` and Node type stripping. No `pnpm install` was run, inside or outside the fixture.
- UI views 63 and 65 are not wired or viewed; this evidence covers package-level logic and generated data only.
- The mapping parser supports a documented subset of TypeScript/TSX exports and flat props interfaces; complex generics, default-export aliases or externally imported prop types are not resolved.
- The fixture patch modifies `src/components/Button.ts` and `test/button.test.mjs`; the commit is created only in the temp fixture repository.

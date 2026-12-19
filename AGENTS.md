# Project Agent Map

This file is the root harness guide for **Stardraft** — a local-first, Windows desktop writing tool for Chinese web-novel authors.

It is the first document an engineer or coding agent should read. Use `docs/INDEX.md` as the navigation hub. Normative product and engineering documents are listed below rather than inside this file's historic template.

> Language rule: this file is English only. Documentation under `docs/` is Chinese unless a spec states otherwise.
> This file is an instantiated project document; `AGENTS.template.md` has been superseded by it.

## 1. Start Here

Read in this order before making changes:

1. `docs/INDEX.md` — documentation map.
2. `docs/misc/progress.md` — **current stage, open gate, next action**. Never assume a stage is unlocked if progress says otherwise.
3. `docs/misc/task-plan.md` — version scope, acceptance, gates, cost rules (§3, §5, §6 are mandatory reading).
4. `docs/v0.2/prd.md` — confirmed requirements for the active version.
5. `docs/v0.2/design.md` — approved interaction design for the active version.
6. `docs/v0.2/tech.md` — confirmed active technical plan. v0.2 implementation, automated gates, manual acceptance and Stage 5 release documents are complete; read `docs/v0.2/test-report.md`, `docs/v0.2/test-cases.md`, `docs/v0.2/release-note.md` and `docs/v0.2/release-plan.md`.
7. `docs/v0.1/prd.md`, `docs/v0.1/design.md`, `docs/v0.1/tech.md` — closed v0.1 product and implementation baseline that v0.2 must preserve.
8. `docs/ARCHITECTURE.md` and `docs/specs/TECH_STACK.md` — system boundaries and technology decisions.
9. Supporting standards, when the task touches them: `docs/specs/DESIGN.md` (visual tokens and component rules), `docs/DATABASE.md` (tables), `docs/RUNBOOKS.md` (commands and release), `docs/specs/CONTRIBUTING.md`, `docs/specs/DOC_STANDARDS.md`, `docs/specs/TEST_STANDARDS.md`.

The active version is **v0.2** only. v0.1 and v0.2 are closed as internal trials (manual acceptance confirmed by the owner on 2026-12-19). Do not start v0.3–v1.0, pre-build their tables/APIs, or implement their features. v0.2 completed Stage 4 and Stage 5: PRD, design and technical plan are confirmed; implementation and automated gates passed (Vitest 114/114, E2E 18/18, line coverage 94.56%, 0.2.0 NSIS package built); manual acceptance was confirmed by the owner on 2026-12-19; `release-note.md` and `release-plan.md` are complete. v0.2 / 0.2.0 is ready for internal trial, not publicly released.

## 2. Authoritative Documents

| Concern | Authoritative source |
|---|---|
| Navigation | `docs/INDEX.md` |
| Current stage / gate / next action | `docs/misc/progress.md` |
| Version scope, acceptance, gates, cost rules | `docs/misc/task-plan.md` |
| Product requirements (active v0.2) | `docs/v0.2/prd.md` — confirmed by the owner on 2026-12-19 |
| Interaction design (active v0.2) | `docs/v0.2/design.md` — approved by the owner on 2026-12-19 |
| Closed v0.1 requirements / interaction / technical baseline | `docs/v0.1/prd.md`, `docs/v0.1/design.md`, `docs/v0.1/tech.md` |
| v0.2 technical plan | `docs/v0.2/tech.md` — confirmed by the owner on 2026-12-19 |
| System boundaries, modules, glossary | `docs/ARCHITECTURE.md` |
| Technology choices, pinned versions, decision log, banned dependencies | `docs/specs/TECH_STACK.md` |
| Visual tokens, app-shell sizes, component and accessibility rules | `docs/specs/DESIGN.md` + approved `docs/v0.1/design.md` |
| Tables, columns, indexes and data-dictionary rules | `docs/DATABASE.md` |
| Setup, commands, packaging, release and troubleshooting | `docs/RUNBOOKS.md` |
| Branch, commit, code and PR conventions | `docs/specs/CONTRIBUTING.md` |
| Document types, naming, gates and maintenance rules | `docs/specs/DOC_STANDARDS.md` |
| Test layers, coverage gates, BDD/TDD and isolation | `docs/specs/TEST_STANDARDS.md` (plus the approved version's tech.md §9 — currently v0.2) |
| Version scope, gates and cost rules | `docs/misc/task-plan.md` §3/§5/§6 |

Precedence for product behavior: **PRD > design > tech**. For visual tokens and cross-version component rules, `docs/specs/DESIGN.md` plus the approved version design are authoritative. For implementation details inside the approved scope, tech is authoritative. For dependencies, TECH_STACK is authoritative. If two documents conflict, stop and report the conflict rather than silently choosing one.

All former `.template.md` files have been instantiated into the authoritative documents above and removed. Do not reintroduce template copies or treat an old template as authoritative.

## 3. Current Stage and Gate History

Recorded approvals (2026-12-18): v0.1 scope, PRD, interaction design and technical plan were confirmed by Rimon. The PRD later recorded one confirmed change to today's word-count rule (deleting a chapter/volume/work subtracts its saved words from that day's total).

**v0.1 is closed as an internal trial.** On 2026-12-19 the owner confirmed manual acceptance. v0.1 evidence: Vitest 72/72 in 10 files, 98.12% line coverage, E2E 10/10, production build and NSIS packaging succeeded. Stage 5 documents exist in `docs/v0.1/release-note.md` and `release-plan.md`. It has not been publicly released; no automatic updates or code signing.

**Active version: v0.2 ("不丢"), accepted for internal trial — Stage 4 automated gates and manual acceptance passed; Stage 5 release documents complete.**

- The owner confirmed `docs/v0.2/prd.md` ("v0.2 PRD 通过"), `docs/v0.2/design.md` ("v0.2 design 通过") and `docs/v0.2/tech.md` ("v0.2 tech 通过") on 2026-12-19.
- v0.2 implementation now includes chapter snapshots and diff/restore, recycle bin, local backups and pre-migration protection, integrity/run-state startup protection, TXT/Markdown/DOCX/EPUB export, TXT/Markdown import, and `.stardraft` work packages. `docx@9.18.0` and `fflate@0.8.4` are installed; schema migration `0001_mushy_the_hand.sql` is present; package version is `0.2.0`.
- Evidence: `docs/v0.2/test-report.md` records Node/Web typecheck, ESLint, Vitest 17 files / 114 tests, 94.56% line coverage, Electron E2E 18/18, production build, NSIS 0.2.0 packaging, packaged-app smoke start, and the owner's 2026-12-19 manual acceptance. `docs/v0.2/test-cases.md` marks partial coverage and the manual checklist; `docs/v0.2/release-plan.md` records the installer SHA-256.
- Next work: internal distribution feedback by the project owner under `docs/v0.2/release-plan.md`. v0.3+ starts only after a separate owner decision; do not begin it automatically. v0.2 is not publicly released; do not configure public downloads, auto-update, or code signing without explicit instruction.
- Do not treat automated tests as manual acceptance, and do not claim a gate passed without recorded evidence.

Stage 0 confirmed the environment baseline: better-sqlite3 13.2.0 ships Node-API prebuilds (no per-runtime rebuild; Vitest runs directly on Node 24), and pnpm needs `nodeLinker: hoisted` with `allowBuilds` for esbuild and electron-winstaller. Electron userData must be set before the single-instance lock/profile initialisation; the E2E runner uses a workspace-local profile because its default AppData is restricted.

## 4. Change Routing

| If the task is about… | Start with |
|---|---|
| What v0.1 includes or excludes | `docs/misc/task-plan.md` §3 and `docs/v0.1/prd.md` §8 |
| A user-visible interaction, copy or visual value | `docs/v0.1/design.md` and PRD acceptance criteria |
| Visual tokens, shell sizes, component or accessibility pattern | `docs/specs/DESIGN.md` (v0.1 baseline in `docs/v0.1/design.md` §4) |
| Database tables, IPC channels, services, validation, test design | `docs/v0.1/tech.md` |
| Adding/removing/upgrading a dependency | `docs/specs/TECH_STACK.md` §2/§4, then `docs/v0.1/tech.md` §2.2 |
| Naming a component or domain term | `docs/ARCHITECTURE.md` §Glossary |
| Build, test, packaging or running commands | `docs/RUNBOOKS.md`; details in `docs/v0.1/tech.md` §2.3/§8/§9 |
| Table/column names or ownership | `docs/DATABASE.md` |
| Contribution, commit, PR, doc or test standards | `docs/specs/CONTRIBUTING.md`, `DOC_STANDARDS.md`, `TEST_STANDARDS.md` |
| Status reporting / restoring context | `docs/misc/progress.md` |

## 5. Engineering Guardrails (v0.1 baseline; v0.2 additions only after its tech is approved)

- **Single data writer.** Electron main is the only process that opens SQLite, writes files or calls the OS. The renderer has no Node integration and reaches data only through the typed preload API.
- **Renderer security.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; deny navigation/new windows/permissions; no remote resources. Do not weaken the production CSP to make a feature work.
- **No network.** v0.1 (and every planned version) produces no network requests: no telemetry, crash reporting, auto-update, remote fonts or HTTP. `connect-src 'none'` in the production build.
- **Typed IPC only.** Every invoke returns `Result<T>`; validate with the shared Zod schema in main; check the sender is the main window; preload exposes only named business methods, never raw `ipcRenderer`.
- **SQLite safety.** WAL, `foreign_keys = ON`, `synchronous = FULL`; multi-step writes in one transaction. Schema changes happen only via Drizzle-generated forward migrations. Do not pre-create tables for unreleased features without an approved tech.md.
- **Autosave invariants.** Follow tech.md §6.1: 800 ms debounce, 5 s max wait, explicit flush before switch/rename/delete/reorder/export/close, failed saves stay dirty and block destructive transitions, 800 ms debounce/pure-DOM handling for IME composition. The close handshake in tech.md §3.5 is mandatory.
- **Single sources of truth.** Word count, daily net increase and progress percentages live once in `src/core/`. The definitions are fixed by the approved version PRD §2 and its tech.md; v0.2 changes only after this gate is passed.
- **Type safety.** TypeScript strict; `as any`, `@ts-ignore`, `@ts-expect-error` are forbidden. Do not suppress lint warnings to get a green gate.
- **Pinned dependencies.** TypeScript is pinned to 5.9.3 for typescript-eslint compatibility. Do not upgrade Electron, React, TipTap, SQLite or TypeScript without a new decision record in TECH_STACK. Use pnpm only; never npm/yarn.
- **Native module.** better-sqlite3 13.2.0 ships Node-API prebuilds (`gypfile: false`) and needs no electron-rebuild or ABI switching. Do not add `electron-builder install-app-deps` or a second native-driver shim. Keep the native prebuild out of the JS bundle and verify it works in packaged Electron. Vitest runs directly on Node 24.
- **No future features.** v0.2 PRD/tech define the permitted additions and are implemented; Search, settings library, AI, sync, tabs, auto-update and v0.3+ features remain out of scope. New ideas go to the task-plan candidate pool.

## 6. Verification Expectations

Once the toolchain is bootstrapped, the contract is (see `docs/v0.1/tech.md` §2.3):

```text
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
pnpm build
```

- Unit and integration tests run with Node 24 directly; E2E uses Playwright against the built Electron application with an isolated `STARDRAFT_USER_DATA_DIR`.
- PRD NFR-06 gate: typecheck, lint, test and build pass; core/persistence/IPC line coverage >= 80%; every PRD user story has an E2E happy path; save/export failure paths have automated coverage.
- Test-only fault hooks are gated by `STARDRAFT_E2E=1` and absent in normal/packaged runs.
- Evidence is part of the change: record commands, environment, results and uncovered high-risk areas in the current version's `test-report.md` (v0.1 evidence remains in `docs/v0.1/test-report.md`). Do not claim a command passed without running it.

## 7. Documentation Drift Rule

- New dependency / version change -> update `docs/specs/TECH_STACK.md` §4 (decision record) and, if it affects the active version, `docs/v0.1/tech.md` §2.2.
- New or changed table/field -> update schema/migration and `docs/DATABASE.md`; update tech.md for v0.1 planning changes.
- New document under `docs/` -> register it in `docs/INDEX.md` in the same change.
- Stage/gate completed or next action changed -> update `docs/misc/progress.md` and the status tables in `docs/misc/task-plan.md`/`docs/INDEX.md`.
- Product scope or visible behavior change -> PRD change and human confirmation; do not silently edit an approved PRD.
- Code is the source of truth once implementation exists; documentation that disagrees must be corrected promptly.
- All standards are now instantiated. Do not add a new `*.template.md` alongside an active document.

## 8. Cost and Scope Discipline

The project owner is deliberately controlling AI cost by developing one slice at a time. In every session:

- Work on the current version/current stage only. Do not generate future-version docs, unused abstractions, extra tables, plugin systems, or "while I'm here" refactors.
- Prefer minimal diffs over regenerating whole files. Before editing, read the relevant current file.
- Do not load the entire repository or future-version docs into context. Use `docs/INDEX.md` routing and read the files needed for the task.
- The stop-loss rule in `task-plan.md` §6 applies: if a task exceeds its estimate by ~50% or two repair rounds still fail, stop, re-scope or split instead of rewriting blindly.
- Commit only when the user asks. Do not revert or overwrite user changes without explicit permission.

## 9. Communication

- Report concrete results, commands run, and any remaining risk. Be explicit about what is not done.
- User-facing conversation and docs are in Chinese; this file stays English.
- When blocked by a missing approval, missing test environment, or a document conflict, stop at the gate and state the single concrete blocker.

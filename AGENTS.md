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
 4. `docs/v1.1/prd.md`, `design.md`, `tech.md`, `test-report.md`, `release-note.md`, `release-plan.md` — **v1.1 "故事圣经" is closed as internal-trial ready after the owner confirmed manual acceptance on 2026-12-21** (unsigned Windows installer `release/Stardraft-1.1.0-setup.exe`, 140,301,737 bytes, SHA-256 in `docs/v1.1/release-plan.md`; in-app updates remain disabled by default; not publicly released). Previous accepted baseline: `docs/v1.0/` (1.0.0). v0.7 sync is in the v1.x+ candidate pool, not scheduled. v0.1–v0.6 are closed as completed; earlier baselines are under `docs/v0.1`–`docs/v0.6`.
5. `docs/v0.2/prd.md`, `docs/v0.2/design.md`, `docs/v0.2/tech.md` — closed v0.2 baseline that v0.3 must preserve; evidence in `docs/v0.2/test-report.md`, `test-cases.md`, `release-note.md` and `release-plan.md`.
6. `docs/v0.1/prd.md`, `docs/v0.1/design.md`, `docs/v0.1/tech.md` — closed v0.1 product and implementation baseline.
7. `docs/ARCHITECTURE.md` and `docs/specs/TECH_STACK.md` — system boundaries and technology decisions.
8. Supporting standards, when the task touches them: `docs/specs/DESIGN.md` (visual tokens and component rules), `docs/DATABASE.md` (tables), `docs/RUNBOOKS.md` (commands and release), `docs/specs/CONTRIBUTING.md`, `docs/specs/DOC_STANDARDS.md`, `docs/specs/TEST_STANDARDS.md`.

**v1.1 "故事圣经" is closed as internal-trial ready.** The owner confirmed manual acceptance on 2026-12-21, instructed a Chinese-message commit + push, and asked for the Windows installer to be built. All Stage 4 automated gates passed (Vitest 258 passed/10 skipped, coverage lines 86.94%, E2E 43/43, `STARDRAFT_PERF=1` 268/268, typecheck/lint/build) with a 40-case SB-EVAL deterministic zero-false-positive benchmark. Real-model SB-EVAL was executed on 2026-12-21 with the owner-configured DeepSeek `deepseek-chat` on a 5-chapter synthetic fixture: one complete success produced 22 evidence-valid candidates, 3 unverified AI tips and a summary draft; replaying all accepted candidates made only the expected c4/c5 hard findings appear (same-chapter c3 was not flagged after the zero-FP boundary fix). It is single-model/single-sample/agent-assessed and extraction was unstable (6 attempts: 3 completed, 3 validation failures — no partial writes, no auto retry); see `docs/v1.1/sb-eval.md`. The unsigned `release/Stardraft-1.1.0-setup.exe` (140,301,737 bytes; SHA-256 `DF80C60D671D5ACDDCF30779A4212C9258ACD072E6689E78E2A5CC76F2623D43`) was built and smoke-tested; **not publicly released**, `release-note.md`/`release-plan.md` are final. v1.2 PRD, design and tech were confirmed by the owner on 2026-12-21; Stage 4 implementation/verification is in progress, and a **v1.2.1 patch increment** was implemented on 2026-12-23 (chapter-drafter single-request default, prompt preview/copy, manual pasted candidates, layered memory Top-N, per-entry provider switching with write-back on success, request/token visibility, review-quote drops, one JSON repair retry, migration `0010_v121_chapter_drafter.sql`). Latest local evidence for v1.2.1: typecheck/lint/build pass, Vitest 285 passed/11 skipped, line coverage 87.31%, `node scripts/verify-migration-0010.mjs` passes. A startup blocker found on 2026-12-23 is fixed: on this machine the OS temp directory is unusable from the Electron main process, so the 0010 table-rebuild migration died with `SQLITE_CANTOPEN` (`MIGRATION_FAILED`, "无法启动，已停止更新数据"); `openDatabase` now pins `PRAGMA temp_store = MEMORY` and `startup.ts` writes the swallowed exception to `<userData>/logs/startup-error.log` (regression test in `tests/integration/backups-and-startup.test.ts`), and the owner's real `.dev-data` migrated to 0010 with row counts intact. **E2E only runs when launched from a non-sandboxed parent process** (own terminal, an `/it` scheduled task, or `Invoke-CimMethod Win32_Process.Create` from an automation shell): from a sandboxed shell the Electron process cannot commit SQLite journal writes and every spec times out on startup. Latest run (WMI-spawned `cmd` batch): **44 passed / 2 failed (2.3m)**. The two remaining failures are pre-existing and unrelated to v1.2.1 (`app.spec.ts:62` new work not appearing in the list, `v10.spec.ts:19` copy-repo button copy timing); two of the original four (`v06.spec.ts:67` reasoning-help copy drift, `v12.spec.ts:42` stale `.cc-chapter-action-row` selector plus a spec still hard-coding the scene-by-scene flow) were fixed on 2026-12-23 — the v12 spec now asserts the default `chapter` mode, one request, and a chapter candidate straight from the context tab. Not committed, not manually accepted, not packaged, not released. `docs/v1.2/test-report.md` records passing typecheck/lint/build, Vitest 269 passed/11 skipped, E2E 44/44, perf 280/280, full-project line coverage 87.64% and aggregate new-creation-module line coverage 91.97% (individual creationContext 68.75%/creationMemory 82.92% remain below 85%), v1.2 context perf 31ms (≤300ms target), and work-package v5 roundtrip. First real-model CC-EVAL was run on a copied owner profile (DeepSeek deepseek-chat, one synthetic fixture): chapter-planner and scene-drafter completed, candidate assembled, review failed quote validation with zero findings written; later real-model steps were not run (see docs/v1.2/cc-eval.md). Creation dirty guard (internal tab/chapter confirmation plus WorkspacePage view/close guards) is now implemented and E2E-covered; still open: some UI/error/keyboard boundaries; not manually accepted, not packaged, not released. v1.3–v1.6 remain unapproved.

## 2. Authoritative Documents

| Concern | Authoritative source |
|---|---|
| Navigation | `docs/INDEX.md` |
| Current stage / gate / next action | `docs/misc/progress.md` |
| Version scope, acceptance, gates, cost rules | `docs/misc/task-plan.md` |
| Product requirements (closed v1.0, confirmed) | `docs/v1.0/prd.md` — confirmed by owner 2026-12-20 including US-07 repository link and sponsor QR images |
| Product requirements (v1.2, confirmed) | `docs/v1.2/prd.md` — owner replied "v1.2 PRD 通过" on 2026-12-21; Stage 1 closed; design and tech confirmed; Stage 4 automated gates pass; not yet manually accepted/released |
| Interaction design (v1.2, confirmed) | `docs/v1.2/design.md` — owner replied "v1.2 design 通过" on 2026-12-21; Stage 2 closed; tech confirmed; Stage 4 implementation/test report in progress |
| Technical plan (v1.2, confirmed) | `docs/v1.2/tech.md` — owner replied "v1.2 tech 通过" on 2026-12-21; Stage 3 closed; Stage 4 implementation/test report at `docs/v1.2/test-report.md` (in progress; not manually accepted/released) |
| v1.2 tests (in progress) | `docs/v1.2/test-cases.md`, `docs/v1.2/test-report.md` — automated gates pass (Vitest 269/11, coverage 87.64%, creation aggregate 91.97%, E2E 44/44, perf 280/280 incl. v1.2 context 31ms); the v1.2.1 patch increment (2026-12-23) adds Vitest 285/11, coverage 87.31%, migration 0010 verification, a `temp_store = MEMORY` + `logs/startup-error.log` fix for the `SQLITE_CANTOPEN` startup blocker, and E2E 44 passed / 2 failed (two pre-existing specs remain: `app.spec.ts:62`, `v10.spec.ts:19`; two others were fixed on 2026-12-23; requires a non-sandboxed parent process — WMI-spawned `cmd` works; sandboxed shells fail at startup); first real-model CC-EVAL run was limited and review failed quote validation (see docs/v1.2/cc-eval.md); do not close/package/release without resolving or owner direction |
| Product requirements (v1.1, confirmed) | `docs/v1.1/prd.md` — owner replied "v1.1 PRD 通过" on 2026-12-21; closed with owner manual acceptance on 2026-12-21; internal-trial ready |
| Interaction design (v1.1, confirmed) | `docs/v1.1/design.md` — owner replied "v1.1 design 通过" on 2026-12-21; closed with owner manual acceptance on 2026-12-21; internal-trial ready |
| Technical plan (v1.1, confirmed) | `docs/v1.1/tech.md` — owner confirmed four tradeoffs and "v1.1 tech 通过" on 2026-12-21; closed with owner manual acceptance on 2026-12-21; no new deps |
| Interaction design (closed v1.0, confirmed) | `docs/v1.0/design.md` — approved by owner 2026-12-20; QR originals under `docs/v1.0/assets/` |
| Technical plan (closed v1.0, confirmed) | `docs/v1.0/tech.md` — approved by owner 2026-12-20; final evidence in `docs/v1.0/test-report.md`, release in `release-plan.md` |
| Latest accepted release (v1.1) | `docs/v1.1/prd.md`, `design.md`, `tech.md`, `test-cases.md`, `test-report.md`, `sb-eval.md`, `release-note.md`, `release-plan.md` — owner manual acceptance confirmed 2026-12-21; unsigned internal-trial installer `release/Stardraft-1.1.0-setup.exe` (140,301,737 bytes, SHA-256 in release-plan); not publicly released; updates default-disabled |
| Previous accepted release (v1.0) | `docs/v1.0/prd.md`, `design.md`, `tech.md`, `test-report.md`, `release-note.md`, `release-plan.md` — owner manual acceptance confirmed 2026-12-20; unsigned internal-trial installer; updates default-disabled |
| Candidate pool | `docs/misc/task-plan.md` §九 — includes sync formerly planned as v0.7; not scheduled |
| Product requirements (closed v0.5) | `docs/v0.5/prd.md` — confirmed by the owner on 2026-12-19; implementation/automation/packaging complete, closed as internal-trial ready |
| Interaction design (closed v0.5) | `docs/v0.5/design.md` — approved by the owner on 2026-12-19 |
| Technical plan (closed v0.5) | `docs/v0.5/tech.md` — confirmed 2026-12-19 |
| Interaction design (closed v0.4) | `docs/v0.4/design.md` — approved by the owner on 2026-12-19 |
| v0.4 technical plan | `docs/v0.4/tech.md` — approved by the owner on 2026-12-19 |
| v0.4 tests, release note and plan | `docs/v0.4/test-cases.md`, `test-report.md`, `release-note.md`, `release-plan.md` — automated gates and owner manual acceptance passed; internal-trial ready |
| Closed v0.4 baseline | `docs/v0.4/prd.md`, `design.md`, `tech.md`, `test-cases.md`, `test-report.md`, `release-note.md`, `release-plan.md` |
| Product requirements (closed v0.4) | `docs/v0.4/prd.md` — confirmed by the owner on 2026-12-19 |
| Closed v0.3 baseline | `docs/v0.3/prd.md`, `docs/v0.3/design.md`, `docs/v0.3/tech.md`, `docs/v0.3/test-report.md`, `docs/v0.3/release-note.md`, `docs/v0.3/release-plan.md` |
| Interaction design (closed v0.3) | `docs/v0.3/design.md` — approved by the owner on 2026-12-19 |
| Closed v0.2 requirements / interaction / technical baseline | `docs/v0.2/prd.md`, `docs/v0.2/design.md`, `docs/v0.2/tech.md` |
| v0.3 technical plan | `docs/v0.3/tech.md` — approved 2026-12-19. `docs/v0.2/tech.md` is the closed v0.2 baseline |
| v0.3 tests, release note and plan | `docs/v0.3/test-cases.md`, `docs/v0.3/test-report.md`, `docs/v0.3/release-note.md`, `docs/v0.3/release-plan.md` — closed; automated gates and manual acceptance passed 2026-12-19 |
| Closed v0.1 requirements / interaction / technical baseline | `docs/v0.1/prd.md`, `docs/v0.1/design.md`, `docs/v0.1/tech.md` |
| System boundaries, modules, glossary | `docs/ARCHITECTURE.md` |
| Technology choices, pinned versions, decision log, banned dependencies | `docs/specs/TECH_STACK.md` |
| Visual tokens, app-shell sizes, component and accessibility rules | `docs/specs/DESIGN.md` + approved `docs/v0.1/design.md` |
| Tables, columns, indexes and data-dictionary rules | `docs/DATABASE.md` |
| Setup, commands, packaging, release and troubleshooting | `docs/RUNBOOKS.md` |
| Branch, commit, code and PR conventions | `docs/specs/CONTRIBUTING.md` |
| Document types, naming, gates and maintenance rules | `docs/specs/DOC_STANDARDS.md` |
| Test layers, coverage gates, BDD/TDD and isolation | `docs/specs/TEST_STANDARDS.md` plus latest approved tech.md (v0.5 §八; v0.4 §七 closed baseline) |
| Version scope, gates and cost rules | `docs/misc/task-plan.md` §3/§5/§6 |

Precedence for product behavior: **PRD > design > tech**. For visual tokens and cross-version component rules, `docs/specs/DESIGN.md` plus the approved version design are authoritative. For implementation details inside the approved scope, tech is authoritative. For dependencies, TECH_STACK is authoritative. If two documents conflict, stop and report the conflict rather than silently choosing one.

All former `.template.md` files have been instantiated into the authoritative documents above and removed. Do not reintroduce template copies or treat an old template as authoritative.

## 3. Current Stage and Gate History

Recorded approvals (2026-12-18): v0.1 scope, PRD, interaction design and technical plan were confirmed by Rimon. The PRD later recorded one confirmed change to today's word-count rule (deleting a chapter/volume/work subtracts its saved words from that day's total).

**v0.1 is closed as an internal trial.** On 2026-12-19 the owner confirmed manual acceptance. v0.1 evidence: Vitest 72/72 in 10 files, 98.12% line coverage, E2E 10/10, production build and NSIS packaging succeeded. Stage 5 documents exist in `docs/v0.1/release-note.md` and `release-plan.md`. It has not been publicly released; no automatic updates or code signing.

**v0.2 ("不丢") is closed as an internal trial.** It passed automated gates (Vitest 114/114, 94.56% line coverage, E2E 18/18, 0.2.0 NSIS packaging and packaged-app smoke) and manual acceptance on 2026-12-19; Stage 5 `release-note.md` and `release-plan.md` are complete. It is an earlier accepted internal-trial build, not publicly released.

**v0.3 ("查与排") is closed as an internal trial.** It passed automated gates (Vitest 135 pass + 1 conditional perf skip; line coverage 94.69%; E2E 21/21; `STARDRAFT_PERF=1` 1M-character / 500-chapter query 19–24 ms), the 0.3.0 unsigned NSIS package and packaged-app smoke. The owner confirmed manual acceptance on 2026-12-19. Stage 5 `release-note.md` and `release-plan.md` exist; it is an earlier accepted internal-trial build, not publicly released.

- On 2026-12-19 the owner chose to start v0.3 and first draft a PRD. The owner then confirmed `docs/v0.3/prd.md` ("v0.3 PRD 通过") with two approved changes: single-chapter maximum 50,000 characters (up from 20,000) and performance baseline 1,000,000 characters / 500 chapters. The owner subsequently confirmed `docs/v0.3/design.md` ("v0.3 design 通过").
- The owner confirmed `docs/v0.3/tech.md` ("v0.3 tech 通过") on 2026-12-19. Implementation followed the approved plan: FTS5 trigram candidate search + exact fallback, generated 0002 schema migration and custom 0003 FTS migration, replayable index queue/rebuild, outlines and statuses, card view, plot threads/foreshadowing, and work package v2 while parsing v1.
- Stage 4/5 artifacts: `docs/v0.3/test-cases.md`, `test-report.md`, `release-note.md`, `release-plan.md`. Final evidence: typecheck/lint/build pass; Vitest 135 pass + 1 conditional perf skip; line coverage 94.69%; E2E 21/21; `STARDRAFT_PERF=1` baseline query 19–24 ms; `release/Stardraft-0.3.0-setup.exe` (unsigned, 133.1 MiB, SHA-256 in release-plan) built and packaged-app smoke passed.
- After v0.3 closure the owner started v0.4 ("设定"); its gates and manual acceptance passed, and it is now closed. Internal v0.3/v0.4 trial distribution/feedback may still happen at the owner's discretion.
- Preserve v0.2/v0.3 data safety and behavior. Do not treat automated tests as manual acceptance, and do not claim a gate passed without recorded evidence. `release/` stays untracked.

**Closed version: v0.4 ("设定") — accepted and internal-trial ready (2026-12-19).**

- On 2026-12-19, after accepting v0.3, the owner chose "启动 v0.4，先写 PRD 草稿". The owner confirmed `docs/v0.4/prd.md` ("v0.4 PRD 通过") with no changes: five fixed entity types, character relationships, per-work manually ordered timeline, chapter links and reverse lookup, and a writing-side setting quick-lookup panel.
- The owner confirmed `docs/v0.4/design.md` ("v0.4 design 通过") and `docs/v0.4/tech.md` ("v0.4 tech 通过") on 2026-12-19; implementation followed the approved plan: migration 0004, settingLibrary services/IPC, undirected canonical relationships, manual timeline, chapter-link lifecycle, work package v3, settings view and 300px writing quick lookup.
- `docs/v0.4/test-report.md`: typecheck/lint passed, Vitest 141 passed + 2 conditional skips, line coverage 92.95%, E2E 22/22, build and unsigned NSIS 0.4.0 build passed, v0.4 performance ≤81.4ms. The owner confirmed manual acceptance ("人工验收通过") on 2026-12-19. The automated packaged-startup probe did not produce passing evidence (isolated launch exited 0 before creating a window/log); its raw record is retained, and the owner manual acceptance is the closure basis. If a trial machine hits a startup problem, keep the installer/source commit and gather logs before continuing distribution.
- `docs/v0.4/release-note.md` and `release-plan.md` are complete; v0.4 / 0.4.0 is closed as internal-trial ready and not publicly released. The installer is `release/Stardraft-0.4.0-setup.exe` (unsigned; SHA-256 in release-plan). The owner fixed and rebuilt the horizontal settings-tabs issue before acceptance.
- Internal v0.4 trial distribution/feedback may still happen at the owner's discretion. v0.5 has since closed as internal-trial ready; its Stage 4 status is recorded below.

**Released version: v1.0 ("发布") — owner manual acceptance passed; closed as internal-trial ready. No active development version.**

- On 2026-12-20 the owner confirmed v0.6 manual acceptance and instructed pushing code, moving v0.7 into the v1.x+ candidate pool, and starting v1.0. Program commit `40c44e6` was pushed to `origin/main`; the unsigned installer was rebuilt (139,651,164 bytes; SHA-256 in `docs/v0.6/release-plan.md`). Final evidence: normal Vitest 202 passed + 8 conditional skips, line coverage 87.29%, E2E 33/33, typecheck/lint/build passed. v0.6 is closed as internal-trial ready, not publicly released.
- On 2026-12-20 the owner replied "v1.0 PRD 通过" and added two requirements: show the open-source Gitee repository address on the homepage; ask for voluntary sponsorship in a lighthearted tone using the supplied Alipay and WeChat payment QR images. The PRD includes US-07 and records both additions. Originals were copied byte-for-byte to `docs/v1.0/assets/sponsor-alipay.jpg` and `sponsor-wechat.png`.
- On 2026-12-20 the owner replied "v1.0 design 通过". The design specifies the homepage footer repository row and default-collapsed playful optional sponsor panel with both local QR images, plus first-run onboarding, read-only sample, help/update settings, update states/save guards, accessibility and responsive behavior.
- The approved tech was implemented: exact `electron-updater@6.8.11`, disabled-by-default update config, injected UpdateService state machine, typed IPC/events, safe-close install handoff, no new migration, transactional sample copying, allowlisted external link, upgrade/performance tests and accessibility fixes. Final report: Vitest 223 passed + 9 skipped, line coverage 85.25%, perf 232/232, E2E 37/37, build passed. Owner manual acceptance confirmed; unsigned 1.0.0 installer exists; real update hosting/signing remains unvalidated and disabled.

**v0.5 ("素材与检查") — Stage 1–3 confirmed; Stage 4 implementation, automated/performance verification and unsigned NSIS packaging complete; closed as internal-trial ready.**

- On 2026-12-19 the owner said "开始v0.5的开发". `docs/v0.5/prd.md` is the Stage 1 PRD: a global material library with cursor insertion, offline Chinese name generator, new-work genre templates, local pre-publish checks with a custom lexicon, a global writing-statistics panel, and daily-goal history. The owner confirmed it with "v0.5 PRD 通过".
- The owner confirmed `docs/v0.5/design.md` with "v0.5 design 通过" on 2026-12-19: the "创作中心" dialog with material library/name generator/writing statistics tabs, writing-toolbar material insertion, new-work template preview, pre-publish-check and custom-lexicon dialog, daily-goal guidance, states and focus behavior.
- `docs/v0.5/tech.md` was confirmed by the owner with "v0.5 tech 通过". Stage 4 implemented four new tables plus migration 0005, materials/preflight/writing-stats/goal-history services, pure TS Aho-Corasick/statistics/name/template algorithms, typed IPC/preload contracts, renderer insertion/polling/close guards, and test/performance gates. `docs/v0.5/test-report.md` records Vitest 183 passed + 6 conditional skips (189/189 with `STARDRAFT_PERF=1`), 91.25% line coverage, E2E 28/28, and passing v0.5 benchmarks. After the owner asked why release lacked a v0.5 installer, `pnpm dist:win` produced unsigned `release/Stardraft-0.5.0-setup.exe` (139,615,295 bytes).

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

## 5. Engineering Guardrails (v0.1 baseline; v0.2–v0.4 approved additions implemented)

- **Single data writer.** Electron main is the only process that opens SQLite, writes files or calls the OS. The renderer has no Node integration and reaches data only through the typed preload API.
- **Renderer security.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; deny navigation/new windows/permissions; no remote resources. Do not weaken the production CSP to make a feature work.
- **No network.** v0.1 (and every planned version) produces no network requests: no telemetry, crash reporting, auto-update, remote fonts or HTTP. `connect-src 'none'` in the production build.
- **Typed IPC only.** Every invoke returns `Result<T>`; validate with the shared Zod schema in main; check the sender is the main window; preload exposes only named business methods, never raw `ipcRenderer`.
- **SQLite safety.** WAL, `foreign_keys = ON`, `synchronous = FULL`; multi-step writes in one transaction. Schema changes happen only via Drizzle-generated forward migrations. Do not pre-create tables for unreleased features without an approved tech.md.
- **Autosave invariants.** Follow tech.md §6.1: 800 ms debounce, 5 s max wait, explicit flush before switch/rename/delete/reorder/export/close, failed saves stay dirty and block destructive transitions, 800 ms debounce/pure-DOM handling for IME composition. The close handshake in tech.md §3.5 is mandatory.
- **Single sources of truth.** Word count, daily net increase and progress percentages live once in `src/core/`. The definitions are fixed by each approved version PRD §2 and tech.md; v0.2–v0.4 are implemented and accepted, and any change requires the relevant later gates.
- **Type safety.** TypeScript strict; `as any`, `@ts-ignore`, `@ts-expect-error` are forbidden. Do not suppress lint warnings to get a green gate.
- **Pinned dependencies.** TypeScript is pinned to 5.9.3 for typescript-eslint compatibility. Do not upgrade Electron, React, TipTap, SQLite or TypeScript without a new decision record in TECH_STACK. Use pnpm only; never npm/yarn.
- **Native module.** better-sqlite3 13.2.0 ships Node-API prebuilds (`gypfile: false`) and needs no electron-rebuild or ABI switching. Do not add `electron-builder install-app-deps` or a second native-driver shim. Keep the native prebuild out of the JS bundle and verify it works in packaged Electron. Vitest runs directly on Node 24.
- **No future features without gates.** v1.1 is closed as internal-trial ready (owner manual acceptance 2026-12-21; commit/push/installer explicitly authorized and done; not publicly released). v1.2 PRD/design/tech are confirmed; Stage 4 automated gates pass and `docs/v1.2/test-report.md` records them; the v1.2.1 patch increment (owner-approved scope, 2026-12-23) is implemented with typecheck/lint/build, Vitest 285/11, coverage 87.31% and migration 0010 verification passing, plus the `temp_store = MEMORY` / `logs/startup-error.log` fix for the `SQLITE_CANTOPEN` startup blocker (OS temp dir unusable from the Electron main process); E2E needs a non-sandboxed parent process (sandboxed shells break Electron's SQLite journaling; a WMI-spawned `cmd` batch works on this machine); the latest run is 44 passed / 2 failed, and both remaining failures (`app.spec.ts:62`, `v10.spec.ts:19`) are pre-existing; the other two previously failing specs (`v06.spec.ts:67`, `v12.spec.ts:42`) were fixed on 2026-12-23. Remaining verification gaps: those 2 pre-existing specs, limited CC-EVAL (review failed quote validation; no real-model revision/finalize/memory path), no real-model chapter-drafter vs scene-by-scene cost/quality comparison, and some UI/error/keyboard boundaries. Do not claim Stage 4 closed, package a release, or start v1.3+ without resolving or owner direction. No new dependency unless tech/TECH_STACK updated.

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

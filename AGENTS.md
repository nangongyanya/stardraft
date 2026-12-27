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
4. `docs/v1.3/prd.md`, `design.md`, `tech.md`, `test-report.md` — **v1.3 "AI 文本落地" (1.3.0) is accepted by the owner on 2026-12-23 and not packaged**: Markdown stays verbatim in outline/setting/material fields with read-only preview only (wide fields split-pane, narrow fields dialog); batch replace includes chapter bodies. `docs/v1.2/` ("章节共创", 1.2.1) was closed as accepted by the owner on 2026-12-23. v1.4 "结构整理" (1.4.0) was implemented the same day with all automated gates green (Vitest 341/11, coverage 86.11%, E2E 55/55, zero migration) and **accepted by the owner on 2026-12-24, not packaged**; evidence in `docs/v1.4/test-report.md`. v1.5 "设定图谱" (relationship graph + outline mind map) was implemented 2026-12-24 with all automated gates green (Vitest 392/11, coverage 86.64%, E2E 60/60, zero migration) and **accepted by the owner on 2026-12-24**; evidence in `docs/v1.5/test-report.md`. v1.2–v1.5 were **packaged in one release pass on 2026-12-24** (`release/Stardraft-1.5.0-setup.exe` plus the existing 1.2.1 / 1.4.0 installers; v1.3 has no standalone installer). v1.6 "个性书房与写作节律" is **kicked off (2026-12-24)** with `docs/v1.6/prd.md` and its **PRD approved by the owner on 2026-12-24** (P-1..P-9 all settled: six theme tokens; fonts = searchable local picker + manual entry + font-file import; reminders only while running; input-heartbeat writing time with 60 s idle cutoff; new `writing_sessions` table + migration 0011; no dark theme this version; demo work "引导示例"; six-step first-run interactive tour; optional advanced tour for AI assistant / story bible / chapter co-writing, never auto-opened); the same owner direction added P-10 (writing-time stats merged into the creative-center stats page, settings keeps only "写作节律") plus US-13 / FR-10 (a writing HUD above the editor: session time, session-average typing rate = session net gain / effective minutes, accumulating across chapters of the same work and resetting only on work change / leaving the editor, pomodoro), so the decision set is P-1..P-10; `docs/v1.6/design.md` is revised to match (472 lines, `WritingHud` replaces `PomodoroBar`) and **approved on 2026-12-24** (D-1..D-4 decided by the agent under owner direction: settings keeps only "外观 / 写作节律"; themes edit in place; custom themes apply in light mode only; the HUD shows only session time / session-average rate / pomodoro), then **Stage 4 was completed on 2026-12-24** (tech approved the same day; migration 0011 `writing_sessions` with no aggregate table; main-process `rhythm.ts` as the single timing source of truth; same-transaction net-char recording in `saveDraft`; `queryLocalFonts` with only `local-fonts` allowed plus a `stardraft-font://` protocol; 15 new invoke channels + `rhythm:tick`; zero new dependencies); all automated gates green (Vitest 456/11, coverage 86.38%, E2E 69/69) with evidence in `docs/v1.6/test-report.md`, and **accepted by the owner on 2026-12-24 (manual acceptance), then packaged as 1.6.0 the same day** (`release/Stardraft-1.6.0-setup.exe`, 140,500,576 bytes, SHA-256 in `docs/v1.6/release-plan.md`; code committed `8e49a5f` and pushed to Gitee/GitHub; runtime smoke blocked by the local single-instance/Electron quirk, real-machine install check advised) — three rounds of acceptance feedback are recorded in that report's §四. `package.json` is 1.6.0 since 2026-12-24 (v1.6 bump). Previous accepted baseline: `docs/v1.1/` (1.1.0, unsigned `release/Stardraft-1.1.0-setup.exe`, SHA-256 in its `release-plan.md`; updates default-disabled; not publicly released). v0.7 sync is in the candidate pool, not scheduled; v0.1–v0.6 are closed.
5. `docs/archive/` — frozen v0.1–v0.6 baselines and their evidence; read only when tracing pre-1.0 behavior (`docs/archive/README.md` lists what each version delivered).
6. `docs/ARCHITECTURE.md` and `docs/specs/TECH_STACK.md` — system boundaries and technology decisions.
7. Supporting standards, when the task touches them: `docs/specs/DESIGN.md` (visual tokens and component rules), `docs/DATABASE.md` (tables), `docs/RUNBOOKS.md` (commands and release), `docs/specs/CONTRIBUTING.md`, `docs/specs/DOC_STANDARDS.md`, `docs/specs/TEST_STANDARDS.md`.

**Environment facts that bite every session.** E2E only passes from a non-sandboxed parent process (WMI-spawned `cmd` batch); `openDatabase` pins `PRAGMA temp_store = MEMORY` because the OS temp dir is unusable from the Electron main process. Stage, open gate, numbers and next action: `docs/misc/progress.md`.

## 2. Authoritative Documents

| Concern | Authoritative source |
|---|---|
| Navigation | `docs/INDEX.md` |
| Current stage / gate / next action | `docs/misc/progress.md` |
| Version scope, acceptance, gates, cost rules | `docs/misc/task-plan.md` |
| Latest accepted version (v2.0 「AI 对话式操作（星尘助手）」, packaged as **2.0.1** on 2026-12-26 and **manually accepted on 2026-12-27**) | `docs/v2.0/prd.md`, `design.md`, `tech.md`, `test-report.md` (§九 acceptance record); installer + SHA-256 in `release-plan.md` |
| Latest packaged build (same 2.0.1; 2.0.0 is void — its `0014` CHECK broke migration on real libraries) | `release/Stardraft-2.0.1-setup.exe` + `docs/v2.0/release-plan.md` |
| Previous accepted version (v1.6 「个性书房与写作节律」, accepted and packaged as 1.6.0 on 2026-12-24) | `docs/v1.6/prd.md`, `design.md`, `tech.md`, `test-report.md`; installer + SHA-256 in `release-plan.md` |
| Packaged internal-trial builds (v1.5 / v1.4 / v1.2.1 / v1.1 / v1.0; v1.3 has no standalone installer) | Each version directory; installer + SHA-256 in its `release-plan.md`; updates default-disabled |
| Closed versions (v0.1–v0.6) | Each version directory; closure evidence in its `test-report.md`; overview in `docs/INDEX.md` |
| System boundaries, modules, glossary | `docs/ARCHITECTURE.md` |
| Technology choices, pinned versions, decision log, banned dependencies | `docs/specs/TECH_STACK.md` |
| Visual tokens, app-shell sizes, component and accessibility rules | `docs/specs/DESIGN.md` + approved `docs/archive/v0.1/design.md` |
| Tables, columns, indexes and data-dictionary rules | `docs/DATABASE.md` |
| Setup, commands, packaging, release and troubleshooting | `docs/RUNBOOKS.md` |
| Branch, commit, code and PR conventions | `docs/specs/CONTRIBUTING.md` |
| Test layers, coverage gates, BDD/TDD and isolation | `docs/specs/TEST_STANDARDS.md` plus the current version's `tech.md` test section |

Precedence for product behavior: **PRD > design > tech**. For visual tokens and cross-version component rules, `docs/specs/DESIGN.md` plus the approved version design are authoritative. For implementation details inside the approved scope, tech is authoritative. For dependencies, TECH_STACK is authoritative. If two documents conflict, stop and report the conflict rather than silently choosing one.

All former `.template.md` files have been instantiated into the authoritative documents above and removed. Do not reintroduce template copies or treat an old template as authoritative.

## 3. Current Stage

- **v1.3 "AI 文本落地" (1.3.0) — accepted 2026-12-23; no standalone installer (shipped inside 1.4.0 / 1.5.0).** Fields keep Markdown verbatim; read-only preview only (wide fields inline split pane, narrow fields read-only dialog); batch replace includes chapter bodies (40 chapters per transaction, whole-batch undo). Gates: typecheck/lint/build, Vitest 307 passed / 11 skipped, coverage 86.94% lines, E2E 49/49, no migration.
- **v1.2 "章节共创" (1.2.1) — accepted 2026-12-23 by owner direction; packaged as 1.2.1.** Known limits carried forward: one CC-EVAL run only (review failed quote validation, not re-run) and some error/keyboard boundaries. Record: `docs/misc/progress.md` → "v1.2 关闭说明".
- **v1.4 "结构整理" — accepted by the owner and packaged (1.4.0) on 2026-12-24.** Long-text import split into chapters with preview, cross-volume chapter move, multi-select batch move, per-chapter file export. PRD: `docs/v1.4/prd.md`; design: `docs/v1.4/design.md`; tech: `docs/v1.4/tech.md` (zero migration; import split uses only heading/separator rules; per-chapter export includes EPUB); evidence and known limits: `docs/v1.4/test-report.md`.
- **v1.5 "设定图谱" — accepted by the owner and packaged on 2026-12-24.** Scope: character relationship graph (read-only derivative of the setting library) + outline mind map that writes back to the outline text (outline stays the single source). PRD: `docs/v1.5/prd.md`.
- **v1.6 "个性书房与写作节律" — accepted by the owner on 2026-12-24 (manual acceptance); every automated gate green; packaged as 1.6.0 the same day; not publicly released.** Custom themes (six tokens, built-in paper theme read-only) + fonts (local enumeration / manual entry / `.ttf|.otf|.ttc` import), daily reminder, pomodoro, foreground writing time merged into the creative-center stats page (two ways of counting), `WritingHud` above the editor (session time / session-average rate / pomodoro), six-step first-run tour with sample prefill (advanced guide kept in the data layer only, no UI entry this version). PRD/design/tech: `docs/v1.6/`. Gates: Vitest 456 passed / 11 skipped, coverage 86.38% lines, E2E 69/69, migration 0011 `writing_sessions`. Known gaps and design deviations: `docs/v1.6/test-report.md` §五/§六.
- **v2.0 "AI 对话式操作（星尘助手）" — packaged as 2.0.1 on 2026-12-26, accepted by the owner on 2026-12-27; 2.0.0 void.** Assistant side pane (works in library, write, outline, setting, story-bible and co-creation views; collapsed state is a bottom-right draggable floating ball whose position is stored locally only) driven by a strict JSON plan over a 17-tool registry with per-level risk, one transaction per step and per-step compensation rollback; asking cards for missing params; sessions/runs/steps persisted (migration 0014 + 0015); `writing_sessions.ai_chars` counted in today's words but excluded from rate; first-run invite gate (`XCSG` / `STARDRAFT` / `写作愉快`, local only) and `Ctrl+J` toggle. Acceptance-pass increments: volume/chapter filter dropdowns and chapter-link pickers list newest first (`8b333f7`), draggable assistant ball (`ab4ad20`). Gates: typecheck/lint, Vitest 563 passed / 11 skipped, coverage 85.35% lines, build and NSIS packaging green, plus `v201-filter-order` (4) and `v201-assistant-ball` (1) E2E. **Still not done: full E2E (`tests/e2e/v20.spec.ts` and regression of the existing suite), candidate card, diagnose card, "含 AI 辅助 N 字" label.** Evidence: `docs/v2.0/test-report.md` (§八 migration re-verified on a copy of a real library, §九 acceptance); installer SHA-256 in `docs/v2.0/release-plan.md`.
- **Closed, packaged and internal-trial ready:** v0.1–v0.6, v1.0–v1.5. Evidence in each `docs/{version}/test-report.md`; installer and SHA-256 in its `release-plan.md`.
- Never treat automated tests as manual acceptance; never claim a gate passed without recorded evidence. `release/` stays untracked.
- E2E only passes from a non-sandboxed parent process (WMI-spawned `cmd` batch); a sandboxed shell fails Electron's SQLite journaling at startup.
- Change history is kept in exactly one place — `docs/misc/progress.md` — plus each version's `test-report.md`. Do not copy it back into this file.

## 4. Change Routing

| If the task is about… | Start with |
|---|---|
| What a closed version (v0.1–v0.6) included or excluded | `docs/misc/task-plan.md` §3; per-version detail in `docs/archive/v0.X/` |
| A user-visible interaction, copy or visual value | the current version's `prd.md` and `design.md`; pre-1.0 baselines in `docs/archive/` |
| Visual tokens, shell sizes, component or accessibility pattern | `docs/specs/DESIGN.md` |
| Database tables, IPC channels, services, validation, test design | `docs/DATABASE.md` + the current version's `tech.md` |
| Adding/removing/upgrading a dependency | `docs/specs/TECH_STACK.md` §2/§4 |
| Naming a component or domain term | `docs/ARCHITECTURE.md` §Glossary |
| Build, test, packaging or running commands | `docs/RUNBOOKS.md` |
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
- **No future features without gates.** Work on the current version/stage only; v1.2–v1.6 are accepted and packaged (internal trial, not publicly released); **v2.0 was packaged as 2.0.1 on 2026-12-26 and manually accepted on 2026-12-27 (2.0.0 void — its `0014` CHECK rejected negative-net writing sessions and broke migration on real libraries; `0014` and `0015` are both fixed now) — internal trial, full E2E not run; do not start v2.1 or another release pass without owner direction**; v2.1+ is only a candidate (the "multi-tab + settings pane" design was discussed on 2026-12-27 and shelved). Do not package, release, or start the next version without owner direction. Status details and open gaps live in `docs/misc/progress.md` and the version's `test-report.md` — read them instead of relying on this file. No new dependency unless `docs/specs/TECH_STACK.md` records the decision.

## 6. Verification Expectations

Once the toolchain is bootstrapped, the contract is (see `docs/RUNBOOKS.md` §四):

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
- Evidence is part of the change: record commands, environment, results and uncovered high-risk areas in the current version's `test-report.md` (v0.1 evidence remains in `docs/archive/v0.1/test-report.md`). Do not claim a command passed without running it.

## 7. Documentation Drift Rule

- New dependency / version change -> update `docs/specs/TECH_STACK.md` §4 (decision record) and the active version's `tech.md`.
- New or changed table/field -> update schema/migration and `docs/DATABASE.md`, plus the active version's `tech.md` when planning changes.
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

<!--
TEMPLATE — Project Agent Map (AGENTS.md)

Reusable skeleton, meant to be dropped into any repository as its harness entrypoint.

To instantiate:
  1. Copy this file to the repository root as `AGENTS.md` (drop the `.template` suffix).
  2. Replace every {{PLACEHOLDER}} listed below.
  3. Delete this comment block and every `> 📝` fill-in note.

Placeholders:
  {{PROJECT_NAME_EN}}   Project name in English (e.g. `Acme`)
  {{PRIMARY_LANGUAGE}}  Primary implementation language (e.g. `TypeScript`)
  {{PACKAGE_MANAGER}}   Package manager for that language (e.g. `pnpm`)
  {{QUALITY_COMMANDS}}  Commands every PR must pass (e.g. `pnpm typecheck`, `pnpm build`)
  {{MODULE_PATH}}       Main application module directory (e.g. `frontend/`)

Language rule for this file: English only.
Documentation under `docs/` is Chinese unless a spec states otherwise.
-->

# Project Agent Map

This file is the root harness guide for {{PROJECT_NAME_EN}}.
It is the first document every engineer and agent should read.
Use `docs/INDEX.md` as the navigation hub.
Use `docs/specs/` as the home for engineering norms.

> Language rule: this file is English only.
> Documentation under `docs/` defaults to Chinese unless a spec states otherwise.

## 1. Start Here

- Start with `docs/INDEX.md` for repository-wide navigation.
- Read `docs/ARCHITECTURE.md` before naming components or flows.
- Read `docs/specs/TECH_STACK.md` before proposing any new dependency.
- Read `docs/specs/CONTRIBUTING.md` before opening a branch, commit, or PR.
- Read `docs/specs/DOC_STANDARDS.md` before writing PRD, tech, design, or runbook docs.
- Read `docs/specs/TEST_STANDARDS.md` before writing tests or claiming quality metrics.
- Read `docs/specs/DESIGN.md` before writing new frontend UI or choosing colors/spacing/layout values.

## 2. Authoritative Docs

When documents conflict, prefer the list below in combination with `docs/INDEX.md` routing.

- `AGENTS.md`: repository entrypoint, task routing, mandatory guardrails, and shared operating rules.
- `docs/INDEX.md`: master navigation page for all repository documentation.
- `docs/ARCHITECTURE.md`: system architecture, current state, and evolution roadmap.
- `docs/DATABASE.md`: data model — tables, ownership, and change rules.
- `docs/RUNBOOKS.md`: local development, build, test, and operational command index.
- `docs/specs/TECH_STACK.md`: confirmed defaults, decision log, and selection timeline.
- `docs/specs/CONTRIBUTING.md`: branch discipline, commit style, PR rules, and contribution workflow.
- `docs/specs/DOC_STANDARDS.md`: document types, naming, lifecycle, and documentation gates.
- `docs/specs/TEST_STANDARDS.md`: all testing standards — layers, coverage gates, BDD/TDD process.
- `docs/specs/DESIGN.md`: UI design tokens, app-shell layout, component patterns, and Do/Don't rules.
- `docs/{version}/prd.md`: confirmed product requirements for that version.
- `docs/{version}/tech.md`: reviewed technical plan for that version.
- `docs/{version}/test-cases.md`: BDD + TDD test cases for that version.
- `docs/{version}/test-report.md`: test execution report for that version.

If a document is not listed here, treat it as non-authoritative until `docs/INDEX.md` registers it.

## 3. Change Routing

Use routing before broad repository search.

| Task | Start Here |
|---|---|
| Write a new PRD | `docs/specs/DOC_STANDARDS.md` |
| Resolve a TBD tech choice | `docs/specs/TECH_STACK.md` |
| Write a commit / PR | `docs/specs/CONTRIBUTING.md` |
| Deploy to an environment | `docs/RUNBOOKS.md` |
| Change a database table or field | `docs/DATABASE.md` |
| Write or run any test | `docs/specs/TEST_STANDARDS.md` |
| Understand system architecture | `docs/ARCHITECTURE.md` |
| Find frontend / module patterns | `{{MODULE_PATH}}AGENTS.md` |
| Choose UI colors/spacing/layout, avoid alignment bugs | `docs/specs/DESIGN.md` |
| Understand version delivery scope | `docs/misc/task-plan.md` |

> 📝 Fill in: add or remove rows so the table matches this repository's real module layout.

## 4. Feature Development Workflow

This repository uses a dual-role operating model: **Planner (规划角色)** and **Executor (执行角色)**.

The roles are tool-agnostic. Map them to your AI tool as follows:

| Abstract Role | Responsibility | Tool mapping (adjust to your stack) |
|---|---|---|
| **Planner (规划角色)** | Requirements clarification, design interviews, technical decisions, risk identification | the tool's planning / thinking mode |
| **Executor (执行角色)** | Doc generation, coding, testing, reporting | the tool's execution / coding mode |

> 📝 Fill in: replace the third column with the concrete modes of the AI tools your team actually uses.

**Handoff rule**: Planner completes a stage → user hands the summary to Executor → Executor generates the target doc → gate check → next stage.

Patch versions (bug fixes, minor tasks) may skip design and release stages. See `docs/specs/DOC_STANDARDS.md §二` for per-version rules.

---

### Stage 1 — Product Requirements

| | |
|---|---|
| **Role** | 规划角色（Planner） |
| **Output** | `docs/{version}/prd.md` |
| **Planner does** | Clarify goals, user stories, acceptance criteria, and out-of-scope boundary |
| **Handoff to Executor** | "规划角色已完成需求访谈，产出如下：[摘要]。请生成 `docs/{version}/prd.md`" |
| **Gate** | Human adds `✅ 已确认 — {YYYY-MM-DD} {name}` at end of file; **no coding before this** |

### Stage 2 — Product Design *(skip if no new UI surfaces)*

| | |
|---|---|
| **Role** | 规划角色（Planner） |
| **Output** | `docs/{version}/design.md` |
| **Planner does** | Define empty/error states, edge cases, interaction details, key transitions |
| **Handoff to Executor** | "规划角色已完成设计访谈，产出如下：[摘要]。请生成 `docs/{version}/design.md`" |
| **Gate** | Human review (no formal sign-off required) |

**Skip condition**: backend-only changes or patch-version fixes with no new UI surfaces.

### Stage 3 — Technical Plan

| | |
|---|---|
| **Role** | 规划角色（Planner） |
| **Output** | `docs/{version}/tech.md` |
| **Planner does** | Clarify architecture decisions, data model, API contracts, module boundaries, technical risks |
| **Handoff to Executor** | "规划角色已完成技术方案访谈，产出如下：[摘要]。请生成 `docs/{version}/tech.md`" |
| **Gate** | `tech.md` must be complete and reviewed; **no coding before this** |

### Stage 4 — Implementation

**Role**: 执行角色（Executor）only

**Step 1 — BDD**: From `prd.md` user stories and acceptance criteria, generate the **BDD section** of `docs/{version}/test-cases.md` as Given/When/Then E2E scenarios. Every user story needs at least one happy-path scenario and one key failure scenario. Versions with frontend UI must complete this step before any implementation code.

**Step 2 — TDD**: From `tech.md` API contracts, data models, and core business logic, generate the **TDD section** of `docs/{version}/test-cases.md` as named test stubs. Then **write those stubs into `tests/`** before writing any implementation code. Stubs must be runnable and failing at this point.

**Step 3 — Implement**: Write implementation code until all TDD stubs pass. Documentation changes must be co-committed in the same change (see §7 Drift Rule).

**Step 4 — Run & Report**: Run full test suite → generate `docs/{version}/test-report.md`.

**Gate**: `test-report.md` line coverage ≥ 80%; **no PR before this**.

### Stage 5 — Release *(when needed)*

| | |
|---|---|
| **Role** | 执行角色（Executor）only |
| **Output** | `docs/{version}/release-note.md` + `docs/{version}/release-plan.md` |
| **Trigger** | "请根据本版本变更生成 release-note 和 release-plan" |
| **Gate** | Human review before publishing |

`release-note.md` = user-facing (features/fixes in plain language).
`release-plan.md` = team-facing (deploy steps, rollback, risk checklist).

---

Full doc content requirements and file naming rules: `docs/specs/DOC_STANDARDS.md`.

## 5. Verification Expectations

- Every PR must pass {{QUALITY_COMMANDS}}.
- Changes to business logic must have test coverage ≥ 80% (line coverage).
- New routes or components must update `docs/ARCHITECTURE.md` (and `{{MODULE_PATH}}AGENTS.md` when the module has one) in the same commit.
- Architecture diagrams must use Mermaid.
- Vocabulary must use canonical terms from `docs/ARCHITECTURE.md §Glossary`.

Evidence is part of the change.
If a claim cannot be traced to a command result or linked document update, the change is incomplete.

## 6. Core Rules

This section is non-negotiable.

### TDD-First Rule

> Unit and integration test stubs must be written into `tests/` from `tech.md` API contracts and data model definitions **before** the corresponding implementation code is written.
> A backend endpoint or core business logic function without a failing test stub is not ready to implement.
> This rule does not apply to frontend UI rendering — those follow BDD E2E scenarios instead.

### BDD-Driven E2E Rule

> E2E test scenarios must be derived from `prd.md` user stories — not reverse-engineered from implementation.
> Every user story that touches a UI surface or an API endpoint must have at least one Given/When/Then scenario in `docs/{version}/test-cases.md` before any implementation starts.
> Scenarios written after the fact do not count toward Stage 4 Gate.

### Type Safety Rule

> `as any`, `@ts-ignore`, `@ts-expect-error` are unconditionally forbidden.
> If a third-party type is incorrect, use a typed assertion with an explicit justification comment.

### Vocabulary Lock

> Use only canonical terms from `docs/ARCHITECTURE.md §Glossary`. No synonym drift allowed.
> Keep terminology stable across both English and Chinese documentation.

Additional standing rules:

- Do not introduce new dependencies without a decision record in `docs/specs/TECH_STACK.md`.
- Treat architecture changes as documentation events — update `docs/ARCHITECTURE.md` in the same commit.
- Keep {{PACKAGE_MANAGER}} as the package manager for all {{PRIMARY_LANGUAGE}} packages. If the repository mixes languages, keep exactly one package manager per language.

> 📝 Fill in: add repository-specific guardrails here (banned APIs, layering rules, generated-code boundaries).

## 7. Documentation Drift Rule

Documents are planning artifacts, not mirrors of code. Once implementation begins, code is the source of truth. Documentation is updated only when the value justifies the effort.

Three-tier rule:

| Change type | Documentation requirement |
|---|---|
| New module, major architecture change, new API surface | Must update the corresponding doc in the same commit |
| Complex bug fix or significant feature adjustment | Write a patch doc (`tech-patch-{desc}.md`) in `docs/{version}/`; updating the original doc is optional |
| Routine bug fix or small adjustment | Change code only; no doc update required |

Always-required drift checks (tier 1 regardless of change size):

- Add a new dependency → update `docs/specs/TECH_STACK.md` in the same commit.
- Add a new doc under `docs/` → register it in `docs/INDEX.md` in the same commit.
- Change a CLI command → update `docs/RUNBOOKS.md` in the same commit.
- Change a database table or field → update `docs/DATABASE.md` in the same commit.

These checks are non-negotiable because they maintain the index that agents rely on for routing.

## 8. Documentation Language Rule

- `AGENTS.md` (this file and all sub-module AGENTS.md): English only.
- All `docs/` content: Chinese, except filenames, technical terms, and code blocks.
- Do not mix languages arbitrarily inside one document.
- Keep official terms stable across both English and Chinese documentation.

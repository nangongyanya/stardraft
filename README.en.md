# Stardraft · 星尘手稿

> A local-first Windows desktop writing app for Chinese web-fiction authors.

Stardraft keeps long-form writing, planning, world-building and revision resources in one local workspace. Works, prose, snapshots, settings, materials and AI generation history live in a local SQLite database. No account is required and core writing works offline. AI connects only when you configure your own OpenAI-compatible service and explicitly start a generation.

**Current version:** 1.0.0 (ready for internal trial; owner manual acceptance passed; Windows x64, unsigned, not publicly released)

**Open-source repository:** [Gitee · nangongyanya/stardraft](https://gitee.com/nangongyanya/stardraft)

## Screenshots

> These are real UI captures of the current version (1480×940). Demo works, materials and AI reply are synthetic content from bundled examples/a local demo service; no real user manuscripts are shown. The AI screenshot uses a local demo model endpoint, not a real provider's output.

### Writing workspace

![Writing workspace: volume/chapter tree, editor, focus writing and preflight checks](docs/assets/screenshots/writing.png)

### Homepage: open-source repository and voluntary sponsorship

| Library homepage: Gitee link and collapsible sponsor entry | Expanded “投喂作者”: Alipay and WeChat QR codes |
| --- | --- |
| ![Library homepage](docs/assets/screenshots/home.png) | ![Expanded sponsor panel](docs/assets/screenshots/sponsor.png) |

### Outlines and Creative Center

| Separate full-width chapter/work outline tabs | Creative Center · material library (sample materials) |
| --- | --- |
| ![Outline module](docs/assets/screenshots/outline.png) | ![Creative Center material library](docs/assets/screenshots/creative-center.png) |

### AI assistant: chapter prose from outline

![AI assistant: context selection, streamed chapter-body result and diff preview](docs/assets/screenshots/ai-assistant.png)

### First-run welcome

![Welcome to Stardraft: local-first, start writing, safe recovery and your own pace](docs/assets/screenshots/welcome.png)

## Features

- **Works and structure**: Create/edit works, organize volumes and chapters, drag-reorder, rename in place, chapter statuses, full-text search (verified around 1,000,000 characters / 500 chapters), and card view.
- **Writing experience**: Paragraphs, bold, italic, undo/redo; customizable font, size, line height, page width, first-line indent, themes, focus mode and F1 shortcut help.
- **Autosave and counts**: 800 ms debounce / 5 s maximum wait, forced save before switches/export/close; failed saves keep the draft dirty and block destructive transitions. Chapter/volume/work/today counts, work targets and daily goals.
- **Data safety**: Snapshots, recycle bin, automatic/manual backups with verification and restore, unclean-exit notice, startup integrity checks and pre-migration/pre-restore backups.
- **Import and export**: UTF-8 TXT/Markdown batch import; TXT/Markdown/DOCX/EPUB export; `.stardraft` work packages (v3 includes settings, accepts v1/v2 imports).
- **Outlines and plot**: Separate work/chapter outlines with full-width editing tabs and autosave; plot threads/foreshadowing with chapter links and reverse lookup.
- **Settings library**: Character, location, faction, item and world-rule entities; aliases/tags, character relationships, manual timeline and writing-side quick lookup.
- **Creative Center**: Global material library with cursor insertion, offline Chinese name generator, work templates, pre-publish sensitive-word/format checks with a custom lexicon, writing statistics and daily-goal history.
- **AI assistance (v0.6, seven capabilities)**: Continue, expand, condense, polish, names, chapter outline and chapter prose from outline. Presets/custom OpenAI-compatible URLs, multiple encrypted API-key profiles, read-only built-in and custom prompt templates, selectable context and budget, previous-chapter ending continuity (last ~3,000 characters), streaming preview/cancel, explicit diff/confirm, Ctrl+Z and history revert. One user-triggered request at a time; no automatic retry or whole-book automation; nothing is written without confirmation.
- **v1.0 release experience**: First-run welcome for an empty library (skippable/reopenable), bundled read-only sample “雪落之夜” (only copied into works/stats on explicit action), Help & Updates settings, homepage Gitee repository link with copy/open, lighthearted voluntary Alipay/WeChat sponsor section (collapsed by default, local static QR images, no payment SDK/QR parsing/tracking), accessibility semantics/focus improvements and reduced-motion CSS.
- **Update center**: Includes an updater state machine and `electron-updater`; **the current internal-trial build has in-app automatic updates disabled and makes no update requests**. It remains disabled until a compliant HTTPS feed, signing policy and real update-install validation are provided. Upgrade manually with a trusted internal installer and a backup for now.

## Data, privacy and network

- **Local-first**: No account, telemetry or remote fonts/analytics. Prose, snapshots, settings, materials and AI history stay local; sponsor images/copy are bundled.
- **Data directory**: Default `%APPDATA%\Stardraft\`; backups under `backups/`. Uninstall keeps data. Back up/restore from Settings → Data Safety.
- **AI privacy**: Only after you configure a provider and explicitly click generate is the selected context/prompt sent to your Base URL. Remote URLs require HTTPS; HTTP is allowed only for loopback. API keys are encrypted with Electron `safeStorage`, write-only and never shown again; errors are sanitized; requests are cancellable and never automatically retried.
- **External links/updates**: The homepage repository opens only the fixed Gitee URL via the main process. Update builds require explicit HTTPS feed + required signing policy; otherwise disabled with zero requests. The current release does not enable real updates.
- **Upgrades**: Back up first. Migrations are forward-only; do not open a migrated database with an older version. v1.0 adds no migration. See the [release plan](./docs/v1.0/release-plan.md).

## Tech stack

- **Runtime**: Electron 45.8.2 + Node.js 24
- **UI**: React 19.3.1 + TypeScript 5.9.3; TipTap / ProseMirror, Radix UI, lucide-react
- **Data**: SQLite (better-sqlite3) + Drizzle ORM; Zod validation; electron-log; electron-updater 6.8.11 (disabled by default)
- **Build/test**: electron-vite, electron-builder 26.18.0 (Windows NSIS), Vitest 5, Playwright 1.66
- **Export**: docx, fflate; Markdown and diff helpers implemented in-house

## Getting started

Requirements: Windows 10/11 x64, Node.js 24 (>=24.15.0, <25), pnpm 11.28.5.

```bash
pnpm install
pnpm dev
pnpm build
pnpm dist:win
```

`pnpm build` writes `out/`; `pnpm dist:win` produces an unsigned NSIS installer under `release/`. Without update configuration, in-app updates stay disabled.

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
STARDRAFT_PERF=1 pnpm test
```

Final evidence: typecheck/lint/build passed; Vitest **223 passed / 9 skipped**; line coverage **85.25%**; all performance tests **232/232**; E2E **37/37**. See the [v1.0 test report](./docs/v1.0/test-report.md).

## Current release limitations

- Internal-trial installer: `release/Stardraft-1.0.0-setup.exe` (unsigned; fingerprint and rollback in the [v1.0 release plan](./docs/v1.0/release-plan.md)). Not publicly released.
- **Real auto-update is not validated**: no production HTTPS feed, Windows signing certificate or 1.0.1 update package exists. The current build shows “in-app automatic updates are not enabled for this build”. Do not treat auto-update as available.
- **Not separately measured**: app startup time, RSS memory, long-stream CPU; Narrator and 125%/150% scaling audits. Existing service benchmarks: opening a 1,000,000-character / 500-chapter work max 18.8 ms, saving 8.8 ms, search regression 23 ms.
- The unsigned installer may trigger SmartScreen; obtain it only from a trusted internal channel. Sponsorship is voluntary and unlocks nothing. Payment QR images are supplied by the owner; payments/refunds are handled offline by the owner.

## Repository layout

```
src/
├── core/       # Pure logic: counts, export, diff, search, templates, AI/home/sample/shortcut helpers
├── main/       # Electron main: DB/migrations, IPC, import/export, backups, AI, updates, external links
├── preload/    # contextBridge allowlisted API
├── renderer/   # React UI, components, stores, styles and bundled local assets
└── shared/     # Shared types, IPC channels and Zod schemas
docs/           # Requirements/design/tech/tests/release docs; start at INDEX
tests/          # Vitest unit/integration/conditional performance and Playwright Electron E2E
```

## Documentation

- [Documentation index](./docs/INDEX.md)
- [Roadmap and gates](./docs/misc/task-plan.md) · [Current progress](./docs/misc/progress.md)
- [Architecture](./docs/ARCHITECTURE.md) · [Database](./docs/DATABASE.md) · [Tech stack](./docs/specs/TECH_STACK.md) · [Test standards](./docs/specs/TEST_STANDARDS.md)
- [v1.0 release notes](./docs/v1.0/release-note.md) · [Release plan](./docs/v1.0/release-plan.md) · [Test report](./docs/v1.0/test-report.md)
- [Project introduction copy (for Gitee/sharing)](./PROJECT_INTRO.md)

## Contributing and license

Pull requests and issues are welcome. Read the [contribution guidelines](./docs/specs/CONTRIBUTING.md) first. Licensed under [Apache License 2.0](./LICENSE).

If Stardraft helps you get unstuck, you can learn about optional sponsorship on the homepage — or simply star the repository. Either is appreciated.

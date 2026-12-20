# Stardraft

> A local-first Windows desktop writing app for Chinese web-fiction authors.

Stardraft (星尘手稿) is a desktop application for writing long-form Chinese fiction. Works, volumes, chapters, prose, settings, settings library and chapter history stay in a local SQLite database; there is no account and no network dependency. Release v0.2, “Lose Nothing,” added snapshots, a recycle bin, backups and restore, multi-format import/export, and startup protection. Version 0.3, “Find and Arrange,” adds full-text search, work/chapter outlines, chapter cards and statuses, and plot threads/foreshadowing. Version 0.4, “Settings,” adds setting entities, character relationships, a manually ordered timeline and a writing-side quick lookup.

**Current version:** 0.6.0 (automated gates and manual acceptance passed; ready for internal trial; v0.5 manual acceptance was not separately recorded)

## Features

- **Works and outline**: Create and edit works, organize long stories into volumes and chapters, reorder siblings by drag and drop, and rename in place.
- **Distraction-light writing**: Paragraphs, bold, italic, undo/redo, customizable font, font size, line height, page width, first-line indent, light/dark themes, and focus mode.
- **Autosave with protection**: Saves after you pause typing and forces a save before switching chapters, exporting, or closing the window. A failed save keeps your draft and blocks switching or closing until you retry, cancel, or explicitly discard changes.
- **Word counts and goals**: Chapter, volume, whole-work, and today's word counts, plus per-work targets, daily goals, and progress.
- **Snapshots**: The first save of non-empty prose creates a snapshot; later snapshots are taken when 10 minutes or a 200-character difference is reached. Keeps the latest 30 automatic snapshots per chapter. Supports manual snapshots with notes, paragraph-level diff, and restore. Restoring first saves the current version as a pre-restore snapshot, so the restore itself can be undone.
- **Recycle bin**: Deleted works, volumes, and chapters go to a recycle bin where they can be restored, permanently deleted, or emptied. Restoring returns an item to its original parent and order and updates today's word count.
- **Local backups and restore**: Automatic backups run after 24 hours when data has changed and keep the latest 10. Manual, pre-migration, and pre-restore backups are never auto-pruned. Restore verifies the backup file and first creates a “before restore” backup. Startup checks database integrity.
- **Text import**: Batch-import UTF-8 TXT and Markdown files. Preview file names, titles, and word counts; reorder files and choose a target volume. Each file becomes one chapter, committed as a single transaction.
- **Multi-format export**: TXT, Markdown, DOCX, and EPUB. Choose a volume/chapter range, include volume titles, and configure chapter-title numbering and work information. TXT output remains compatible with v0.1 when work information is off.
- **Work packages**: Export and import current active content as a `.stardraft` archive. v0.3 packages carry outlines, chapter statuses, plot threads, and chapter links, and still accept v0.2 packages. Importing always creates a new work and never overwrites an existing one. Packages exclude snapshots, the recycle bin, backups, settings, and statistics.
- **Startup protection**: If the database is corrupt, startup stops and shows the data directory and backup location. An unclean previous exit produces a non-blocking notice.
- **Full-text search**: Search chapter titles, prose, chapter outlines, and the work outline with literal Chinese matching, work/volume filters, highlighted snippets, and match navigation. v0.3 supports chapters up to 50,000 characters and is verified at a roughly 1,000,000-character / 500-chapter baseline.
- **Outlines**: Separate work and chapter outlines autosave without affecting word counts, and snapshot restore never replaces them.
- **Chapter cards and statuses**: View title, word count, status, and outline summary by volume; reorder siblings by drag and keep the tree and export order in sync; filter Draft / Needs revision / Completed / Published.
- **Plot threads and foreshadowing**: Per-work items with type, status, notes, and many-chapter links, with reverse lookup from chapters. Recycle-bin and backup behavior preserves the new data.

## Data and privacy

- **Local-first**: No accounts, telemetry, or network requests. Prose, snapshots, and backups stay on your machine.
- **Default data directory**: `%APPDATA%\Stardraft\`. View or open it from “Settings → Data & About”; backups are stored in its `backups/` subdirectory.
- **Protected operations**: A pre-migration backup is created before database upgrades, and a pre-restore backup before restoring. For major operations, keeping a manual copy of the whole data directory is still recommended.
- **Upgrade note**: Database migrations are forward-only. Do not open a migrated data directory with an older version.

## Tech Stack

- **Runtime**: Electron 45 + Node.js 24
- **UI**: React 19 + TypeScript 5.9; editor built on TipTap / ProseMirror
- **Data**: SQLite via better-sqlite3 + Drizzle ORM; shared types and validation with Zod
- **Export**: docx (DOCX), fflate (EPUB and work-package ZIP); Markdown serialization and paragraph diff are custom pure functions
- **Build and test**: electron-vite, electron-builder, Vitest, Playwright

## Quick Start

### Requirements

- Windows 10/11 x64
- Node.js 24 (>= 24.15.0, < 25)
- pnpm 11.28.5

### Install and develop

```bash
pnpm install
pnpm dev
```

### Build and package

```bash
pnpm build
pnpm dist:win
```

`pnpm build` writes runtime files to `out/`; `pnpm dist:win` creates the NSIS installer in `release/`. The current Windows installer is unsigned and has no automatic updates.

### Checks and tests

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:e2e
```

## Project Structure

```
src/
├── core/               # Core logic (word count, exports, snapshot diff, import, work packages)
├── main/               # Electron main process
│   ├── db/             # Database, migrations, repositories
│   ├── ipc/            # IPC registration, validation, handlers
│   ├── services/       # Works, volumes, chapters, snapshots, recycle bin, backups, import/export
│   └── index.ts        # Entry point and lifecycle
├── preload/            # Preload script (allow-listed bridge API)
├── renderer/           # React renderer
│   ├── components/     # UI components
│   ├── lib/            # Save controller, draft flush, formatting, etc.
│   ├── stores/         # State management
│   └── styles/         # Global styles and theme tokens
└── shared/             # Shared types, IPC contracts, and Zod schemas
```

## Documentation

Detailed documentation lives in `docs/`:

- [Documentation index](./docs/INDEX.md)
- [Roadmap and development gates](./docs/misc/task-plan.md)
- [Tech stack](./docs/specs/TECH_STACK.md)
- [Architecture](./docs/ARCHITECTURE.md)
- [Database design](./docs/DATABASE.md)

## Contributing

Pull Requests are welcome. Please read the [Contribution Guidelines](./docs/specs/CONTRIBUTING.md) first for branch strategy, commit conventions, and the PR process.

## License

[Apache License 2.0](./LICENSE)

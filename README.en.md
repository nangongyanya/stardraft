# Stardraft (星稿)

Stardraft is a desktop writing application designed for creators, supporting work management, chapter editing, auto-save, typesetting theme customization, and TXT export functionality.

## Features

- **Work Management**: Create, edit, and delete works; supports hierarchical structure of volumes and chapters
- **Writing Workspace**: Immersive editor, supports chapter title and body editing
- **Auto-Save**: Edit content is automatically saved; provides save failure protection when closing
- **Typesetting & Themes**: Customize fonts, font sizes, line spacing, and theme color (Light/Dark)
- **Word Count**: Total work word count, new words added today, daily writing goal and progress display
- **TXT Export**: Supports export scope selection by volume/chapter, generates plain text files
- **Data Directory**: Customizable data storage location; supports opening the data directory

## Tech Stack

- **Runtime**: Electron + Node.js
- **Frontend**: React + TypeScript + ProseMirror (Editor)
- **Backend**: Electron Main Process + SQLite (Drizzle ORM)
- **Build**: electron-vite + electron-builder
- **Test**: Vitest (Unit/Integration) + Playwright (E2E)

## Quick Start

### Environment Requirements

- Node.js 18+
- pnpm 8+

### Install Dependencies

```bash
pnpm install
```

### Development Mode

```bash
pnpm dev
```

### Build & Package

```bash
pnpm build
```

After packaging is complete, the executable files are located in the `release` directory.

### Testing

```bash
# Run all tests
pnpm test

# Run unit and integration tests
pnpm test:unit

# Run E2E tests
pnpm test:e2e
```

## Project Structure

```
src/
├── core/               # Core business logic (word count, export, local dates, etc.)
├── main/               # Electron Main Process
│   ├── db/             # Database & Repositories
│   ├── ipc/            # IPC Channel Registration & Handlers
│   ├── services/       # Business Services (Works, Volumes, Chapters, Settings, Stats)
│   └── index.ts        # Entry & Lifecycle
├── preload/            # Preload Scripts (Bridge API)
├── renderer/           # React Renderer Process
│   ├── components/     # UI Components
│   ├── lib/            # Utility Libraries (Save Controller, Formatting, etc.)
│   ├── stores/         # State Management
│   └── styles/         # Styles (CSS Variables & Global Styles)
└── shared/             # Shared Types & Schema
```

## Documentation

Detailed documentation is located in the `docs` directory:

- [Project Plan](./docs/misc/task-plan.md)
- [Tech Stack](./docs/specs/TECH_STACK.md)
- [Architecture Design](./docs/ARCHITECTURE.md)
- [Database Design](./docs/DATABASE.md)
- [Version Docs](./docs/v0.1/)

## Contributing

Pull Requests are welcome. Please refer to the [Contribution Guidelines](./docs/specs/CONTRIBUTING.md) to learn about branch strategies, commit conventions, and the PR process.

## License

MIT License
# PersonalFLOW

[![License: EUPL-1.2](https://img.shields.io/badge/license-EUPL--1.2-blue.svg)](LICENSE)

A privacy-focused contact management system for freelancers, consultants, and small teams.

## Overview

PersonalFLOW is a versatile tool designed for managing personal and professional relationships with a strong emphasis on data privacy. It stores your contacts, meeting notes, and attachments in an encrypted local database while offering optional cloud synchronization for multi-device access.

## Key Features

- **Secure Contact Management**: Store contacts with unlimited notes and attachments
- **Encrypted Local Storage**: All data is encrypted using AES-256
- **Automated Follow-Up Reminders**: Never forget to reconnect with important contacts
- **Manual LinkedIn Data Enrichment**: Import key profile details with one click
- **Cross-Platform Support**: Use on Mac, Windows, and mobile devices
- **Intelligent AI Assistance**: Generate outreach templates and summarize notes
- **Detailed Reporting**: Track communication frequency and follow-up effectiveness
- **Cloud Sync Option**: Optional subscription-based sync between devices

## Tech Stack

### Frontend

- **UI Framework**: React 18 with TypeScript
- **Desktop Platform**: Electron (cross-platform for Mac & Windows)
- **Mobile**: React Native for iOS & Android
- **State Management**: React hooks with unified data layer
- **Styling**: Tailwind CSS with custom design system
- **Component Library**: Custom UI components with Storybook

### Backend & Data

- **Database**: SQLite (local) with AES-256 encryption
- **ORM**: Better-SQLite3 with custom migration system (Umzug)
- **Architecture**: Knowledge Graph-first with 3 core tables (entities, relations, observations)
- **Service Architecture**: 7 core services + workflow services with facade pattern
- **IPC**: Electron IPC with 7 unified handlers and automatic registration
- **File Processing**: CSV import/export with encoding detection and validation
- **Migration System**: Umzug-based database migrations with up/down support

### Development & Testing

- **Build Tool**: Vite with Electron-Vite
- **Testing Framework**: Vitest with React Testing Library
- **Test Types**: Unit, Integration, and E2E testing with Playwright
- **Type Checking**: TypeScript with strict mode
- **Linting**: ESLint with custom rules
- **Code Formatting**: Prettier

### AI & Intelligence

- **AI Integration**: Local AI models (via Transformers.js) with optional external APIs (GPT-4/Claude)
- **Model Support**: ONNX models, WebML acceleration, and memory-efficient processing
- **Vector Search**: Local embeddings for contact deduplication and similarity search
- **Content Analysis**: LLM-powered contact analysis, company extraction, and suggestions
- **Knowledge Graph**: Relationship intelligence and semantic data organization

### Security & Privacy

- **Encryption**: AES-256 for local data storage
- **Authentication**: Biometric authentication support
- **Credential Storage**: System keychain integration
- **Data Sanitization**: PII sanitization for logging

### Services & Integrations

- **Email Integration**: Gmail API with OAuth2 and modular service architecture
- **CSV Import/Export**: Bulk contact import with encoding detection and validation
- **Performance Monitoring**: Custom performance tracking and health checks

## Download

Get the installer from the [latest release](https://github.com/ch8ri0s/PersonalFlow/releases/latest):

- **macOS** (Apple Silicon): the `.dmg` file
- **Windows** (x64): the `.exe` installer
- **LinkedIn Chrome extension**: the `PersonalFLOW-extension-….zip` file

## Quick Start

### Prerequisites

- Node.js 22+
- macOS 10.15+ or Windows 10+
- Git

### Development Setup

1. **Clone and install**:

   ```bash
   git clone <repository-url>
   cd PersonalFlow
   npm install
   ```

2. **Start development**:

   ```bash
   npm run dev  # Starts Electron app with hot reload
   ```

3. **Run tests**:
   ```bash
   npm test                   # Run all tests
   npm run test:watch         # Run tests in watch mode
   npm run test:coverage      # Generate coverage report
   npm run test:e2e           # End-to-end tests with Playwright
   ```

## Native Modules

The encrypted SQLite driver (`better-sqlite3-multiple-ciphers`) ships prebuilt
Node-API binaries that load under both Node.js and Electron, so nothing is
rebuilt after `npm ci`, before tests, or before `npm run dev`. `npm start` and
`npm run dev` first run `scripts/verify-native-modules.cjs`, which checks that
the driver loads on this machine.

## Development Commands

### Building

```bash
npm run build              # Build for production
npm run build:mac         # Build for macOS
npm run build:win         # Build for Windows
```

### Testing

```bash
npm test                  # Run all tests with Vitest
npm run test:watch        # Run tests in watch mode
npm run test:coverage     # Generate coverage report
npm run test:e2e          # End-to-end tests with Playwright
npm run test:ui           # Run tests with Vitest UI
npm run test:fast         # Fast test run (single fork)
```

### Development

```bash
npm run dev               # Start Electron development
npm run typecheck         # Type checking
npm run lint              # ESLint
npm run format            # Prettier formatting
```

## Project Structure

```
PersonalFlow/
├── src/
│   ├── electron/
│   │   └── handlers/migrated/  # 7 unified IPC handlers
│   ├── renderer/               # Electron renderer (React UI)
│   ├── services/kg/            # Core KG services (7 services)
│   │   └── workflows/          # Workflow services (SOLID)
│   ├── repositories/           # Repository pattern
│   ├── database/
│   │   └── migrations/         # Umzug-based migrations
│   └── utils/                  # Shared utilities
├── tests/                      # Unit, integration & E2E tests
├── scripts/                    # Build and utility scripts
└── docs/                       # Documentation
```

## Features

- 🔒 **Privacy-First**: AES-256 encrypted local storage, no cloud dependency
- 🕸️ **Knowledge Graph**: All data as entities and relationships — 3 core tables, infinite flexibility
- 🤖 **Local AI**: Transformers.js for entity extraction, deduplication, and semantic search
- 🖥️ **Desktop App**: Electron for macOS and Windows
- 🌐 **Multi-Language**: English and French support
- ⚡ **Performance**: 10-100x faster queries with optimized indexes and PRAGMA tuning

## AI Agent Access (MCP)

PersonalFLOW ships an [MCP](https://modelcontextprotocol.io) server so a local AI
agent (Claude Desktop, Cursor, …) can query your knowledge graph. Everything
stays on your machine — the agent talks to the local server, which reads the
local database.

**Access is off by default.** Enable it in **Settings → Integrations → AI Agent
Access**, where you also grant read / write / delete permissions separately. The
server refuses to start while the master switch is off, and refuses to start if
it cannot read that setting.

That screen shows a ready-to-paste `mcp.json` snippet with the correct command,
path and environment for your install — copy it rather than writing one by hand.
It differs between a packaged app and a source checkout:

- **Packaged app** — launches the app's own binary with `ELECTRON_RUN_AS_NODE=1`.
  This needs no Node.js installed on the user's machine.
- **Source checkout** — uses `node` against `dist-mcp/mcp/server.js`. Build it
  first with `npm run build:mcp`, or use `scripts/start-mcp-server.cjs`, which
  checks that the database driver loads before starting.

## Command Line (`pflow`)

A CLI over the same local database, useful for scripting and for agents that
prefer a shell to MCP.

```bash
npm run build:cli && npm link   # from a source checkout

pflow status                    # database + service health
pflow search        --data '{"query":"acme"}'
pflow create-contact --data '{"first_name":"Ada","last_name":"Lovelace"}'
pflow add-note      --data '{"contact_id":"…","content":"met at conf"}'
pflow network       --data '{"contact_id":"…"}'
```

Every command accepts input as `--data '<json>'`, on stdin, or as flags, and
returns JSON on stdout so results pipe cleanly into other tools.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the
development setup, the checks to run and the branch model (pull requests go to
`dev`). Every commit must be signed off (`git commit -s`) under the
[Developer Certificate of Origin](https://developercertificate.org/).

This project follows a [Code of Conduct](CODE_OF_CONDUCT.md). Report security
problems privately, as described in [SECURITY.md](SECURITY.md).

## License

Copyright (c) 2024-2026 PersonalFLOW

Licensed under the [European Union Public Licence v. 1.2](LICENSE) (EUPL-1.2).

## Database Migrations

PersonalFLOW uses [Umzug](https://github.com/sequelize/umzug) for database migrations, providing a structured way to version and evolve the database schema over time.

### Using Migrations

The following migration commands are available in this project:

```bash
# Create a new migration file
npm run migration:create <migration-name>

# Run all pending migrations
npm run migration:up

# Revert the most recent migration
npm run migration:down

# List pending migrations
npm run migration:pending

# List executed migrations
npm run migration:executed

# Test the migration system (for development)
npm run migration:test
```

### Creating Migrations

To create a new migration, run:

```bash
npm run migration:create add-my-feature
```

This will create a timestamped file in `src/database/migrations/` with the following structure:

```typescript
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  // Implement schema changes for migration up
  db.exec(`
    -- Add your SQL statements here
  `);
}

export async function down(db: Database): Promise<void> {
  // Implement schema changes for migration down (reverting the up changes)
  db.exec(`
    -- Add your SQL statements here to revert the changes
  `);
}
```

### Migration Best Practices

- Always include both `up` and `down` functions
- Ensure `down` properly reverses everything done in `up`
- Use explicit transaction handling for complex migrations
- Test migrations on a development database before production
- Keep migrations small and focused on specific schema changes
- Use SQL comments to document complex changes

### UI Migration Management

A migration management UI is available at `/settings/migrations` in the application, allowing administrators to:

- View pending and executed migrations
- Run migrations
- Revert the last migration
- Create new migrations

## Privacy & Security

PersonalFLOW prioritizes your data privacy:

- All data is stored locally by default
- Strong encryption (AES-256) protects your information
- Cloud sync is optional and encrypted end-to-end
- Biometric authentication leverages your device's security features
- No sensitive data is sent to external services without consent

## Support

For issues and questions:

- 📖 Check [docs/](docs/) for detailed documentation
- 🐛 Report bugs via GitHub Issues
- 💬 Join discussions in GitHub Discussions

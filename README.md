# PersonalFlow CRM

A privacy-focused contact management system for freelancers, consultants, and small teams.

## Overview

PersonalFlow CRM is a versatile tool designed for managing personal and professional relationships with a strong emphasis on data privacy. It stores your contacts, meeting notes, and attachments in an encrypted local database while offering optional cloud synchronization for multi-device access.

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
- **Service Architecture**: Hierarchical service architecture with dependency injection
- **IPC**: Electron IPC with unified handler factory and automatic registration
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
- **Professional Networks**: LinkedIn integration for contact enrichment
- **Payments**: Stripe for subscription management
- **Analytics**: Privacy-compliant usage analytics with PostHog integration
- **LLM Observability**: Opik integration for AI operation monitoring
- **Performance Monitoring**: Custom performance tracking and health checks

## Quick Start

### Prerequisites

- Node.js 18+ (recommended: use Node.js 18.x for Electron development)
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

## Node.js Version Management

PersonalFlow CRM automatically handles Node.js version conflicts between Electron (Node.js 18) and your system Node.js version.

### Automatic Rebuilding

- **Before development**: Native modules are rebuilt for Electron (Node.js 18)
- **Before tests**: Native modules are rebuilt for your current Node.js version
- **No manual intervention needed!**

### Manual Commands (if needed)

```bash
# Rebuild for Electron development
npm run rebuild-electron

# Rebuild for current Node.js (tests)
npm run rebuild-node

# Rebuild for both environments
npm run rebuild-all

# Check version status
npm run check-versions
```

### Using NVM (Recommended)

If you have NVM installed, you can switch between Node.js versions:

```bash
# For Electron development
nvm use 18
npm run dev

# For testing with latest Node.js
nvm use node
npm test
```

See [docs/node-version-management.md](docs/node-version-management.md) for detailed troubleshooting.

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
│   ├── main/              # Electron main process
│   ├── renderer/          # Electron renderer (React UI)
│   ├── services/          # Business logic services
│   ├── database/          # Database schema and migrations
│   └── utils/             # Shared utilities
├── tests/                 # Test files
├── scripts/               # Build and utility scripts
└── docs/                  # Documentation
```

## Features

- 🔒 **Privacy-First**: AES-256 encrypted local storage
- 📱 **Cross-Platform**: Electron (macOS/Windows) + React Native (iOS/Android)
- 🤖 **AI-Powered**: Local AI models + optional GPT-4/Claude integration
- 📊 **Analytics**: Communication frequency and follow-up tracking
- 🔄 **Sync**: Optional encrypted cloud synchronization
- 🌐 **Multi-Language**: English and French support

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Make your changes and add tests
4. Run tests: `npm test`
5. Commit: `git commit -m 'Add amazing feature'`
6. Push: `git push origin feature/amazing-feature`
7. Open a pull request

## License

[MIT License](LICENSE)

## Database Migrations

PersonalFlow CRM uses [Umzug](https://github.com/sequelize/umzug) for database migrations, providing a structured way to version and evolve the database schema over time.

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

PersonalFlow CRM prioritizes your data privacy:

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

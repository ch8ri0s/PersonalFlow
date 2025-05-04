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

- **Storage**: SQLLite (local) with AES-256 encryption
- **Desktop Platforms**: Native/cross-platform tools for Mac & Windows
- **Mobile**: React Native for iOS & Android
- **AI Integration**: Local Mistral model with option for external APIs (GPT-4/Claude)
- **Payments**: Stripe for subscription management

## Getting Started

### Prerequisites

- Node.js (v16+)
- Yarn or npm
- Python 3.8+ (for DuckDB integration)

### Installation

1. Clone this repository

   ```
   git clone https://github.com/yourusername/personalflow-crm.git
   cd personalflow-crm
   ```

2. Install dependencies

   ```
   yarn install # or npm install
   ```

3. Configure environment variables

   ```
   cp .env.example .env
   # Edit .env with your API keys and configuration
   ```

4. Start the development server
   ```
   yarn dev # or npm run dev
   ```

## Privacy & Security

PersonalFlow CRM prioritizes your data privacy:

- All data is stored locally by default
- Strong encryption (AES-256) protects your information
- Cloud sync is optional and encrypted end-to-end
- Biometric authentication leverages your device's security features
- No sensitive data is sent to external services without consent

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

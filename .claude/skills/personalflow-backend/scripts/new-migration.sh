#!/bin/bash
# Generate a new PersonalFlow migration file with correct patterns
# Usage: bash new-migration.sh <migration-name>
#
# Example: bash .claude/skills/personalflow-backend/scripts/new-migration.sh add-contact-tags-table

if [ -z "$1" ]; then
  echo "Usage: new-migration.sh <migration-name>"
  echo "Example: new-migration.sh add-contact-tags-table"
  exit 1
fi

NAME="$1"
TIMESTAMP=$(date +%Y%m%d%H%M%S)
FILENAME="${TIMESTAMP}-${NAME}.ts"
MIGRATIONS_DIR="$(git rev-parse --show-toplevel)/src/database/migrations"

if [ ! -d "$MIGRATIONS_DIR" ]; then
  echo "Error: migrations directory not found at $MIGRATIONS_DIR"
  exit 1
fi

FILEPATH="${MIGRATIONS_DIR}/${FILENAME}"

cat > "$FILEPATH" << 'TEMPLATE'
import type Database from 'better-sqlite3-multiple-ciphers';

export function up(db: Database.Database): void {
  db.exec(`
    -- TODO: Add your migration SQL here
  `);
}

export function down(db: Database.Database): void {
  db.exec(`
    -- TODO: Add your rollback SQL here
  `);
}
TEMPLATE

echo "Created migration: $FILEPATH"

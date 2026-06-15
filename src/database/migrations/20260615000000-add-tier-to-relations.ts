// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`ALTER TABLE relations ADD COLUMN tier TEXT NOT NULL DEFAULT 'unknown'`);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`ALTER TABLE relations DROP COLUMN tier`);
}

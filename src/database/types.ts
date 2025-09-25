import type Database from 'better-sqlite3';

export type Migration = (db: Database.Database) => Promise<void>;

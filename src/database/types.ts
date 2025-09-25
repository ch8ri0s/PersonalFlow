import type Database from 'better-sqlite3-multiple-ciphers';

export type Migration = (db: Database.Database) => Promise<void>;

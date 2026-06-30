// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure helpers for the macOS Messages database — no SQLite/IO dependency.
 *
 * Kept separate from IMessageBridge (which does the actual read-only DB access)
 * so these deterministic conversions can be unit-tested without loading the
 * native better-sqlite3 binding. The bridge's DB I/O is exercised by
 * integration/e2e tests instead.
 */
import os from 'node:os';
import path from 'node:path';

/** Unix seconds at the Apple "Mac absolute time" epoch (2001-01-01 UTC). */
export const APPLE_EPOCH_UNIX_SECONDS = 978_307_200;

/** Default location of the Messages database on macOS. */
export function getDefaultChatDbPath(): string {
  return path.join(os.homedir(), 'Library', 'Messages', 'chat.db');
}

/**
 * Convert a raw Messages `message.date` value to epoch milliseconds.
 * Newer macOS stores nanoseconds since the Apple epoch; older versions store
 * seconds. We disambiguate by magnitude.
 */
export function appleDateToUnixMs(raw: number | null | undefined): number | null {
  if (raw == null || raw === 0 || Number.isNaN(raw)) return null;
  // Nanoseconds since 2001 are ~1e17 today; seconds since 2001 are ~8e8.
  const seconds = raw > 1e12 ? raw / 1e9 : raw;
  return Math.round((seconds + APPLE_EPOCH_UNIX_SECONDS) * 1000);
}

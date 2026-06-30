// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageBridge — read-only reader over the macOS Messages database.
 *
 * Reads `~/Library/Messages/chat.db` (overridable for tests) WITHOUT writing
 * to it: the connection is opened `readonly` so it never contends with the
 * Messages app for write locks. Only conversation participant handles and
 * timing metadata are read — never message bodies — to honour the plugin's
 * privacy boundary.
 *
 * Reading chat.db requires the app to have macOS **Full Disk Access**; when
 * that is missing the open fails with EPERM, which {@link getStatus} maps to a
 * clear "permission" reason instead of throwing.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import DatabaseConstructor from 'better-sqlite3-multiple-ciphers';
import type { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../../utils/logger';
import type { IMessageHandleRecord, IMessageStatus } from '../types/IMessage.types';

/** Unix seconds at the Apple "Mac absolute time" epoch (2001-01-01 UTC). */
const APPLE_EPOCH_UNIX_SECONDS = 978_307_200;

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

export class IMessageBridge {
  private readonly dbPath: string;
  private db: Database | null = null;

  constructor(dbPath?: string) {
    this.dbPath = dbPath ?? getDefaultChatDbPath();
  }

  /** Whether the plugin can run on this platform. */
  isAvailable(): boolean {
    return process.platform === 'darwin';
  }

  /**
   * Report availability/permission status without throwing. A successful open
   * (and immediate close) is the most reliable probe for Full Disk Access.
   */
  getStatus(): IMessageStatus {
    if (!this.isAvailable()) {
      return { available: false, connected: false, reason: 'iMessage sync requires macOS' };
    }
    if (!fs.existsSync(this.dbPath)) {
      return {
        available: true,
        connected: false,
        reason: 'Messages database not found — is the Messages app set up on this Mac?',
      };
    }
    try {
      this.open();
      return { available: true, connected: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isPermission = /EPERM|operation not permitted|authoriz|access/i.test(message);
      return {
        available: true,
        connected: false,
        reason: isPermission
          ? 'Full Disk Access is required to read your Messages history. Grant it in System Settings → Privacy & Security → Full Disk Access.'
          : `Unable to open Messages database: ${message}`,
      };
    }
  }

  /**
   * Return one record per distinct handle that has messages newer than
   * `sinceRowId`, aggregated across iMessage/SMS services. Ordered by ascending
   * `lastRowId` so callers can advance their cursor deterministically.
   */
  listHandlesSince(sinceRowId = 0): IMessageHandleRecord[] {
    const db = this.open();
    // handle.id is the address (phone/email); a single address may have several
    // handle rows (one per service), so we group by the address itself.
    const rows = db
      .prepare(
        `SELECT h.id AS handle,
                MAX(m.ROWID) AS lastRowId,
                COUNT(m.ROWID) AS messageCount,
                MAX(m.date) AS lastDateRaw
           FROM handle h
           JOIN message m ON m.handle_id = h.ROWID
          WHERE m.ROWID > ?
          GROUP BY h.id
         HAVING lastRowId > ?
          ORDER BY lastRowId ASC`
      )
      .all(sinceRowId, sinceRowId) as Array<{
      handle: string;
      lastRowId: number;
      messageCount: number;
      lastDateRaw: number | null;
    }>;

    return rows
      .filter((r) => typeof r.handle === 'string' && r.handle.trim().length > 0)
      .map((r) => ({
        handle: r.handle.trim(),
        lastRowId: r.lastRowId,
        messageCount: r.messageCount,
        lastMessageAt: appleDateToUnixMs(r.lastDateRaw),
      }));
  }

  /** Lazily open the read-only connection. Throws on permission/IO failure. */
  private open(): Database {
    if (this.db) return this.db;
    this.db = new DatabaseConstructor(this.dbPath, {
      readonly: true,
      fileMustExist: true,
    });
    return this.db;
  }

  /** Close the connection if open. Safe to call repeatedly. */
  close(): void {
    if (this.db) {
      try {
        this.db.close();
      } catch (error) {
        logger.warn('IMessageBridge: failed to close chat.db', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      this.db = null;
    }
  }
}

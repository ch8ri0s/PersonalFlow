// SPDX-License-Identifier: EUPL-1.2
/**
 * Nested transaction bookkeeping for MainDatabaseService: the outermost level
 * is a real `BEGIN IMMEDIATE` transaction, every inner level a SAVEPOINT.
 *
 * The depth only moves after its SQL succeeds. A COMMIT or RELEASE that
 * throws (e.g. SQLITE_BUSY) leaves the transaction open in SQLite, so the
 * depth must still say so for the caller's rollback() to undo it; decrementing
 * first made that rollback throw "No active transaction", mask the real error
 * and leave the connection stuck inside the open transaction.
 */
import type BetterSqlite3 from 'better-sqlite3';
import { logger } from '../../../utils/logger';
import { SecurityValidator } from '../../../utils/securityValidation';

export class NestedTransactionStack {
  private savepoints: string[] = [];
  private _depth = 0;

  /** 0 = no transaction, >0 = nested level. */
  get depth(): number {
    return this._depth;
  }

  begin(db: BetterSqlite3.Database): void {
    if (this._depth === 0) {
      // IMMEDIATE takes the write lock up front to prevent write conflicts
      db.prepare('BEGIN IMMEDIATE').run();
      logger.debug('Transaction started');
    } else {
      const savepoint = `sp_${Date.now()}_${this._depth}`;
      // Validate savepoint name to prevent SQL injection
      SecurityValidator.validateSavepointName(savepoint);
      db.prepare(`SAVEPOINT ${savepoint}`).run();
      this.savepoints.push(savepoint);
      logger.debug(`Savepoint created: ${savepoint}`, { depth: this._depth });
    }
    this._depth++;
  }

  commit(db: BetterSqlite3.Database): void {
    this.requireOpen('commit');

    if (this._depth === 1) {
      db.prepare('COMMIT').run();
      this.reset();
      logger.debug('Transaction committed');
      return;
    }

    this.leaveSavepoint(db, ['RELEASE SAVEPOINT'], 'Savepoint released');
  }

  /**
   * When SQLite has already ended the transaction on its own (some failed
   * COMMITs roll back automatically), there is nothing left to undo: the
   * depth is reset instead of issuing a ROLLBACK that would throw and mask
   * the caller's original error.
   */
  rollback(db: BetterSqlite3.Database): void {
    this.requireOpen('rollback');

    if (!db.inTransaction) {
      logger.warn('Transaction already ended by SQLite; resetting depth', {
        depth: this._depth,
      });
      this.reset();
    } else if (this._depth === 1) {
      db.prepare('ROLLBACK').run();
      this.reset();
      logger.debug('Transaction rolled back');
    } else {
      // Rolling back to a savepoint doesn't release it, so release it too
      const statements = ['ROLLBACK TO SAVEPOINT', 'RELEASE SAVEPOINT'];
      this.leaveSavepoint(db, statements, 'Rolled back to savepoint');
    }
  }

  private requireOpen(action: 'commit' | 'rollback'): void {
    if (this._depth === 0) {
      throw new Error(`No active transaction to ${action}`);
    }
  }

  /** Runs `statements` on the innermost savepoint, then pops one level. */
  private leaveSavepoint(
    db: BetterSqlite3.Database,
    statements: string[],
    label: string
  ): void {
    const savepoint = this.savepoints.at(-1);
    if (savepoint) {
      SecurityValidator.validateSavepointName(savepoint);
      for (const sql of statements) db.prepare(`${sql} ${savepoint}`).run();
    }
    this.savepoints.pop();
    this._depth--;
    logger.debug(`${label}: ${savepoint}`, { depth: this._depth });
  }

  private reset(): void {
    this._depth = 0;
    this.savepoints = [];
  }
}

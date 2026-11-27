// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-336 — run one best-effort approval step (a contact's email or company
 * link) all-or-nothing.
 *
 * The step writes into a draft as it goes and returns true only when every
 * row it meant to write landed. It runs in a SAVEPOINT nested in the approval
 * transaction and in a graph-change scope nested in the approval's scope:
 * - success: RELEASE, hand the scope's announcements to the approval's scope,
 *   merge the draft into the outcome;
 * - `false`, a throw, or a RELEASE that throws: ROLLBACK TO the savepoint,
 *   drop the step's announcements and its draft, log a warning. The approval
 *   goes on.
 *
 * The approval fails instead (the error is rethrown and the approval's own
 * catch rolls the whole transaction back) when continuing would be unsafe:
 * - SQLite ended the whole transaction during the step (e.g. a
 *   `RAISE(ROLLBACK)` trigger): best-effort handling would go on in
 *   autocommit;
 * - the savepoint stack moved under the step (another chain began or closed a
 *   level on the shared connection): releasing would close someone else's
 *   savepoint;
 * - the `ROLLBACK TO` itself throws. `NestedTransactionStack` lowers its depth
 *   only after the SQL succeeds, so a single outer rollback would target the
 *   savepoint again and leave the outer transaction open. The step therefore
 *   rolls the whole transaction back first; the outer rollback then finds
 *   SQLite out of the transaction and resets the stack.
 *
 * Without a database handle (unit callers only; every production approval
 * passes `MainDatabaseService`), the step keeps the pre-DW-336 behaviour: no
 * rollback, its rows and announcements are kept, and the warning says no
 * savepoint was available.
 */
import { logger } from '../../../../utils/logger';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { openGraphChangeScope } from '../../graphChange/graphChangeScope';
import type { ApprovalResult } from './SuggestionApproval.types';
import type { TouchedRow } from './approvalSnapshotDiff';

export interface StepDraft {
  result: Omit<ApprovalResult, 'suggestion'>;
  touched: TouchedRow[];
}

export interface BestEffortStepOptions {
  db?: IDatabaseAccess;
  suggestionId: string;
  /** "link the email" — used in the warning. */
  label: string;
  /** Where a committed (or, without a db, any) draft is merged. */
  into: StepDraft;
}

function describeFailure(failure: unknown): string {
  if (failure === undefined) return 'a write returned no result';
  if (failure instanceof Error) return failure.message;
  if (typeof failure === 'string') return failure;
  if (
    typeof failure === 'number' ||
    typeof failure === 'boolean' ||
    typeof failure === 'bigint'
  ) {
    return failure.toString();
  }
  try {
    // A function or symbol serialises to undefined.
    return JSON.stringify(failure) ?? 'an unserialisable failure';
  } catch {
    return 'an unserialisable failure';
  }
}

function merge(into: StepDraft, draft: StepDraft): void {
  Object.assign(into.result, draft.result);
  into.touched.push(...draft.touched);
}

/** What the step saw right after opening its savepoint. */
interface SavepointGuard {
  /** Stack depth after BEGIN, when the handle reports it. */
  depth: number | undefined;
  /** The raw connection was inside a transaction after BEGIN. */
  open: boolean;
}

function openGuard(db: IDatabaseAccess): SavepointGuard {
  return { depth: depthOf(db), open: db.db?.inTransaction === true };
}

/** False only when a transaction open at BEGIN has since been ended. */
function stillInTransaction(
  db: IDatabaseAccess,
  guard: SavepointGuard
): boolean {
  return !guard.open || db.db?.inTransaction === true;
}

function depthOf(db: IDatabaseAccess): number | undefined {
  return typeof db.getTransactionDepth === 'function'
    ? db.getTransactionDepth()
    : undefined;
}

function transactionEnded(failure: unknown): Error {
  return new Error(
    `SQLite ended the approval transaction during a best-effort step: ${describeFailure(failure)}`,
    { cause: failure }
  );
}

/** Throws when closing our savepoint would be unsafe (see the module doc). */
function assertSafeToClose(
  db: IDatabaseAccess,
  guard: SavepointGuard,
  failure: unknown
): void {
  if (!stillInTransaction(db, guard)) throw transactionEnded(failure);
  const depth = depthOf(db);
  if (guard.depth !== undefined && depth !== guard.depth) {
    throw new Error(
      `Savepoint stack moved during a best-effort step (expected depth ${guard.depth}, found ${depth}); refusing to close another chain's savepoint`
    );
  }
}

/** ROLLBACK TO our savepoint; on failure, abandon the whole transaction. */
function rollbackOwnSavepoint(
  db: IDatabaseAccess,
  guard: SavepointGuard,
  failure: unknown
): void {
  if (!stillInTransaction(db, guard)) throw transactionEnded(failure);
  try {
    db.rollbackTransaction();
  } catch (rollbackError) {
    try {
      if (db.db?.inTransaction) db.db.prepare('ROLLBACK').run();
    } catch (abandonError) {
      logger.error('Could not abandon the approval transaction', {
        error:
          abandonError instanceof Error
            ? abandonError.message
            : String(abandonError),
      });
    }
    throw rollbackError;
  }
}

async function runStep(
  draft: StepDraft,
  scope: ReturnType<typeof openGraphChangeScope>,
  step: (draft: StepDraft) => Promise<boolean>
): Promise<{ applied: boolean; failure: unknown }> {
  try {
    return { applied: await scope.run(() => step(draft)), failure: undefined };
  } catch (error) {
    return { applied: false, failure: error ?? new Error('unknown failure') };
  }
}

export async function runBestEffortStep(
  options: BestEffortStepOptions,
  step: (draft: StepDraft) => Promise<boolean>
): Promise<void> {
  const { db, suggestionId, label, into } = options;
  const draft: StepDraft = { result: {}, touched: [] };
  const scope = openGraphChangeScope();

  if (!db) {
    const { applied, failure } = await runStep(draft, scope, step);
    scope.commit();
    merge(into, draft);
    if (!applied) {
      logger.warn(
        `Failed to ${label} during approval; no savepoint available, rows kept`,
        { suggestionId, error: describeFailure(failure) }
      );
    }
    return;
  }

  db.beginTransaction();
  const guard = openGuard(db);
  let { applied, failure } = await runStep(draft, scope, step);
  try {
    assertSafeToClose(db, guard, failure);
  } catch (error) {
    scope.discard();
    throw error;
  }

  if (applied) {
    try {
      db.commitTransaction();
    } catch (error) {
      applied = false;
      failure = error;
    }
  }
  if (applied) {
    scope.commit();
    merge(into, draft);
    return;
  }

  scope.discard();
  rollbackOwnSavepoint(db, guard, failure);
  logger.warn(`Failed to ${label} during approval; step rolled back`, {
    suggestionId,
    error: describeFailure(failure),
  });
}

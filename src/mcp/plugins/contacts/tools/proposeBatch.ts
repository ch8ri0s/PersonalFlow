// SPDX-License-Identifier: EUPL-1.2
/**
 * propose-batch tool (Story 77.3) — queue up to 500 people an agent
 * discovered (typically a mailbox's correspondents) in one call, each exactly
 * as `propose-contact` would.
 *
 * - Every item runs `propose-contact`'s own per-item path (`proposeOne`), so
 *   the two tools cannot drift: existing contact, hidden owner, pending,
 *   dismissed / blocklisted, company inference, the 77.2 duplicate flag,
 *   noise, pending cap.
 * - More than {@link PROPOSE_BATCH_MAX_ITEMS} items refuses the whole call
 *   `over_limit` before anything runs (with empty `results`); an item that
 *   fails `propose-contact`'s schema is refused `invalid` on its own, with
 *   its first schema issue as `error`.
 * - Once an item hits the pending cap, later new people are refused
 *   `pending_cap` without running.
 * - The pending / dismissed scans and the blocklist read run once per call.
 *   Items run one after another, yielding to the event loop between them
 *   (Story 70.4 budget); never `Promise.all` over items.
 * - A repeat of an earlier address in the same call is `already_pending`,
 *   naming the first occurrence's suggestion when it has one.
 * - The answer is compact JSON: one result per item, in input order, the
 *   tallies, and one shared message.
 *
 * It never writes the graph, only suggestion rows.
 */

import { PROPOSE_BATCH } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import {
  countBatchResults,
  writeBatchResponse,
  type WriteBatchItemResult,
} from '../../../catalog/writeResults';
import { errorResponse } from '../../../utils';
import {
  AGENT_PENDING_CAP,
  PROPOSE_BATCH_MAX_ITEMS,
} from '../../../../shared/agentSurface/agentProposal';
import { yieldToEventLoop } from '../../../../utils/yieldToEventLoop';
import {
  PROPOSE_ITEM_SCHEMA,
  handlerLoaders,
  normalizeEmail,
  prefetchProposalState,
  proposalSource,
  proposeOne,
  type ItemOutcome,
  type ProposeContactLoaders,
  type ProposeContext,
  type SuggestionPipelineLike,
} from './proposeContact';

/** A batch item's compact answer: no per-item message or legacy status. */
function toBatchItem(
  index: number,
  email: string,
  outcome: ItemOutcome
): WriteBatchItemResult {
  if ('error' in outcome && outcome.queued) {
    // Written, but its id could not be read back: proposed, without an id.
    return {
      index,
      email,
      result: 'proposed',
      error: outcome.error,
    } as unknown as WriteBatchItemResult;
  }
  if ('error' in outcome) {
    // No write-result code says "the write failed": the item is refused with
    // the failure spelled out, never passed off as a bulk sender.
    return {
      index,
      email,
      result: 'refused',
      reason: 'invalid',
      error: outcome.error,
    };
  }
  const { body } = outcome;
  return {
    index,
    email,
    result: body.result,
    ...(body.result === 'refused' ? { reason: body.reason } : {}),
    ...(body.suggestion_id ? { suggestion_id: body.suggestion_id } : {}),
    ...(body.contact ? { contact: body.contact } : {}),
    ...(body.possible_duplicate_of
      ? { possible_duplicate_of: body.possible_duplicate_of }
      : {}),
  } as WriteBatchItemResult;
}

/** The batch's one shared message, from its tallies. */
function batchMessage(counts: ReturnType<typeof countBatchResults>): string {
  const parts = [
    `${counts.proposed} queued for review in PersonalFLOW → Suggestions; the user decides whether each becomes a contact. A result with possible_duplicate_of may be that existing contact: do not merge or re-propose it. Refused items wrote nothing; do not retry them unchanged.`,
  ];
  if (counts.errors > 0) {
    parts.push(
      `${counts.errors} item(s) carry an error: their write failed or could not be confirmed. Read each error and report it; do not treat those people as bulk senders.`
    );
  }
  if (counts.refused_by_reason.pending_cap) {
    parts.push(
      `This session reached ${AGENT_PENDING_CAP} proposals waiting for the user; stop proposing and ask the user to review the Suggestions Inbox first.`
    );
  }
  return parts.join(' ');
}

/** Per-call batch state: the parsed items and the first answer per address. */
interface BatchRun {
  ctx: ProposeContext;
  /** Address → the first occurrence's suggestion id, if it had one. */
  seen: Map<string, string | undefined>;
  /** Set once an item hits the pending cap: later new people skip the work. */
  capped: boolean;
}

/** `path: message` of the first schema issue; never the item's values. */
function firstIssue(error: {
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>;
}): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid item';
  const path = issue.path.map(String).join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}

async function proposeBatchItem(
  index: number,
  raw: unknown,
  run: BatchRun
): Promise<WriteBatchItemResult> {
  const parsed = PROPOSE_ITEM_SCHEMA.safeParse(raw);
  if (!parsed.success) {
    const rawEmail = (raw as { email?: unknown } | null)?.email;
    return {
      index,
      ...(typeof rawEmail === 'string' ? { email: rawEmail } : {}),
      result: 'refused',
      reason: 'invalid',
      error: firstIssue(parsed.error),
    };
  }
  const email = normalizeEmail(parsed.data.email);
  if (run.seen.has(email)) {
    const first = run.seen.get(email);
    return {
      index,
      email,
      result: 'refused',
      reason: 'already_pending',
      ...(first ? { suggestion_id: first } : {}),
    };
  }

  if (run.capped) {
    // The session is at the cap: every later new person would be refused
    // too, so skip the lookups, the scoring and the pipeline run.
    run.seen.set(email, undefined);
    return { index, email, result: 'refused', reason: 'pending_cap' };
  }

  let outcome: ItemOutcome;
  try {
    outcome = await proposeOne(parsed.data, run.ctx);
  } catch (error) {
    outcome = {
      error: `Error: ${error instanceof Error ? error.message : 'Failed to propose contact'}`,
    };
  }
  const item = toBatchItem(index, email, outcome);
  const suggestionId =
    typeof item.suggestion_id === 'string' ? item.suggestion_id : undefined;
  run.seen.set(email, suggestionId);
  if (item.result === 'refused' && item.reason === 'pending_cap') {
    run.capped = true;
  }
  return item;
}

/** Addresses of the items that parse, for the once-per-call reads. */
function batchEmails(items: readonly unknown[]): string[] {
  return items.flatMap((raw) => {
    const parsed = PROPOSE_ITEM_SCHEMA.safeParse(raw);
    return parsed.success ? [normalizeEmail(parsed.data.email)] : [];
  });
}

export function createProposeBatchHandler(
  services: AgentHandlerServices,
  loaders: ProposeContactLoaders | (() => Promise<SuggestionPipelineLike>) = {}
): AgentToolHandler<typeof PROPOSE_BATCH> {
  const lazy = handlerLoaders(loaders);

  return async (args, { scope, caller }) => {
    if (args.items.length > PROPOSE_BATCH_MAX_ITEMS) {
      // Refused whole, in the shape of every batch answer: no results.
      return writeBatchResponse({
        result: 'refused',
        reason: 'over_limit',
        results: [],
        counts: countBatchResults([]),
        message: `A batch takes at most ${PROPOSE_BATCH_MAX_ITEMS} people; this one has ${args.items.length}. Nothing was proposed. Split it into calls of ${PROPOSE_BATCH_MAX_ITEMS} or fewer.`,
      });
    }
    try {
      // Fail the whole call before any write when the pipeline cannot load.
      await lazy.getPipeline();
      const run: BatchRun = {
        ctx: {
          services,
          scope,
          source: proposalSource(PROPOSE_BATCH.name, args.origin, caller),
          prefetch: await prefetchProposalState(
            services,
            batchEmails(args.items)
          ),
          ...lazy,
        },
        seen: new Map(),
        capped: false,
      };
      const results: WriteBatchItemResult[] = [];
      // One item after another, handing the event loop a turn between them
      // (Story 70.4 budget); never Promise.all over items.
      for (const [index, raw] of args.items.entries()) {
        if (index > 0) await yieldToEventLoop();
        results.push(await proposeBatchItem(index, raw, run));
      }
      const counts = countBatchResults(results);
      return writeBatchResponse({
        results,
        counts,
        message: batchMessage(counts),
      });
    } catch (error) {
      return errorResponse(
        `Error: ${(error instanceof Error && error.message) || 'Failed to propose contacts'}`
      );
    }
  };
}

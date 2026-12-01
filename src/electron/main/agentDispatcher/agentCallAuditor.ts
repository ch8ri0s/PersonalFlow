// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent call auditor (Story 71.2, AD-25): the only writer of
 * `agent_call` rows. Each dispatcher `call` becomes one `data_access` row
 * whose `metadata_json` is exactly the tuple
 * `{ action, at, host_id, session_id, profile, tool, outcome, reason,
 * entity_ids_returned, params_hash }` (`AgentCallAuditRecord`), never caller
 * text, argument names, error text or sizes.
 *
 * - `outcome` / `reason`: a typed refusal code → `refused` with that code;
 *   a proposal the pending cap refused (77.1) → `refused` / `pending_cap`;
 *   a call refused by the full call queue (70.4) → `refused` / `queue_full`;
 *   a throw → `failed` / `internal_error`; an untyped `isError` →
 *   `failed` / `tool_error`; otherwise `succeeded` / null.
 * - Refusals coalesce per `(host, reason)`: the first is written before the
 *   call returns, the rest become one summary row with `coalesced: n` when
 *   the window ends or on {@link flush}. The window is 10 s, except for the
 *   limiter's reasons (`RATE_LIMITED`, `session_ceiling`, Story 71.8): 60 s,
 *   so a limiter hit is audited at most once per minute per host.
 * - Fail closed: {@link ready} is false without a sink or an HMAC key, and
 *   the dispatcher then refuses the call before its tool runs. A write that
 *   fails after the tool ran is logged only: the data has already left.
 */
import {
  AGENT_CALL_ACTION,
  type AgentCallAuditRecord,
  type AgentCallOutcomeValue,
  type AgentCallReason,
} from '../../../shared/agentSurface/agentCallAudit';
import {
  readAgentErrorCode,
  type AssistantHostId,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AuditLogSink } from '../../../mcp/auditSink';
import type { AgentToolName } from '../../../mcp/catalog';
import { logger } from '../../../utils/logger';
import {
  REFUSAL_COALESCE_WINDOW_MS,
  RefusalCoalescer,
  type CoalescerScheduler,
  type RefusalSummary,
} from '../agentLedger/refusalCoalescer';
import type {
  AgentCallAuditor,
  AgentCallOutcome,
  AgentDispatchContext,
} from './dispatcherSeams';
import type { ParamsHasher } from './paramsHash';
import {
  AGENT_LIMITER_AUDIT_WINDOW_MS,
  AGENT_LIMITER_REASONS,
} from './agentRateLimits';
import { extractReturnedEntityIds } from './returnedEntityIds';

export interface CreateAgentCallAuditorOptions {
  /** Read at write time: the sink may come and go with the service tree. */
  getAuditLog: () => AuditLogSink | null;
  hasher: ParamsHasher;
  /** Clock of the coalescing windows (tests). */
  now?: () => number;
  schedule?: CoalescerScheduler;
  /**
   * Story 71.6: called after a row (call or coalesced summary) was written,
   * so main can tell an open Agent Activity panel. Never fails the call.
   */
  onRecorded?: () => void;
}

export interface AgentCallAuditorWithLifecycle extends AgentCallAuditor {
  ready(): Promise<boolean>;
  /** Emits every pending summary; resolves once their writes finished. */
  flush(): Promise<void>;
}

interface Classified {
  tool: AgentToolName | null;
  outcome: AgentCallOutcomeValue;
  reason: AgentCallReason | null;
  entity_ids_returned: string[];
  params_hash: string | null;
}

/** The latest call folded into an open refusal window. */
interface Suppressed {
  host_id: AssistantHostId;
  reason: AgentCallReason;
  at: string;
  profile: string;
}

const LIMITER_REASONS: ReadonlySet<string> = new Set(AGENT_LIMITER_REASONS);

/** Story 71.8: a limiter hit is audited at most once per minute per host. */
export function agentRefusalWindowMs(reason: string): number {
  return LIMITER_REASONS.has(reason)
    ? AGENT_LIMITER_AUDIT_WINDOW_MS
    : REFUSAL_COALESCE_WINDOW_MS;
}

function windowKey(host_id: string, reason: string): string {
  return `${host_id}|${reason}`;
}

function classify(outcome: AgentCallOutcome, hasher: ParamsHasher): Classified {
  switch (outcome.kind) {
    case 'invalid_envelope':
      return {
        tool: null,
        outcome: 'refused',
        reason: 'INVALID_INPUT',
        entity_ids_returned: [],
        params_hash: hasher.hash(null, outcome.params),
      };
    case 'unavailable':
      return {
        tool: null,
        outcome: 'refused',
        reason: 'NOT_AVAILABLE_TO_HOSTS',
        entity_ids_returned: [],
        params_hash: hasher.hash(outcome.name, outcome.args),
      };
    case 'busy': {
      const tool = outcome.entry?.name ?? null;
      return {
        tool,
        outcome: 'refused',
        reason: 'queue_full',
        entity_ids_returned: [],
        params_hash: hasher.hash(tool ?? outcome.name, outcome.args),
      };
    }
    case 'tool': {
      const tool = outcome.entry.name;
      const params_hash = hasher.hash(tool, outcome.args);
      const base = { tool, entity_ids_returned: [], params_hash };
      if (outcome.status === 'threw') {
        return { ...base, outcome: 'failed', reason: 'internal_error' };
      }
      const code = readAgentErrorCode(outcome.result);
      if (code) {
        return { ...base, outcome: 'refused', reason: outcome.reason ?? code };
      }
      // Story 77.1: a tool that ran but refused its item (`pending_cap`).
      if (outcome.reason && outcome.result.isError !== true) {
        return { ...base, outcome: 'refused', reason: outcome.reason };
      }
      if (outcome.result.isError === true) {
        return { ...base, outcome: 'failed', reason: 'tool_error' };
      }
      return {
        ...base,
        outcome: 'succeeded',
        reason: null,
        entity_ids_returned: extractReturnedEntityIds(tool, outcome.result),
      };
    }
  }
}

/** One line from tuple fields only: closed values and a catalog name. */
function describeRecord(record: AgentCallAuditRecord): string {
  const reason = record.reason ? ` (${record.reason})` : '';
  const coalesced =
    record.coalesced === undefined ? '' : `, ${record.coalesced} more`;
  return `Agent call by ${record.host_id} to ${record.tool ?? 'an unserved tool'}: ${record.outcome}${reason}${coalesced}`;
}

export function createAgentCallAuditor(
  options: CreateAgentCallAuditorOptions
): AgentCallAuditorWithLifecycle {
  const { getAuditLog, hasher } = options;
  const suppressed = new Map<string, Suppressed>();
  /** Summary writes not finished yet; `flush` awaits them (Story 70.6). */
  const summaryWrites = new Set<Promise<void>>();
  const coalescer = new RefusalCoalescer({
    onSummary: (summary) => {
      const pending = writeSummary(summary);
      summaryWrites.add(pending);
      void pending.finally(() => summaryWrites.delete(pending));
    },
    now: options.now,
    windowMs: agentRefusalWindowMs,
    schedule: options.schedule,
  });

  async function write(record: AgentCallAuditRecord): Promise<void> {
    const sink = getAuditLog();
    if (!sink) {
      logger.warn('Agent call not recorded: audit log unavailable', {
        tool: record.tool,
        outcome: record.outcome,
      });
      return;
    }
    try {
      const result = await sink.logEvent(
        'data_access',
        describeRecord(record),
        {
          integration: 'mcp',
          processed_locally: true,
          metadata_json: JSON.stringify(record),
        }
      );
      if (!result.success) {
        logger.error('Agent call audit write failed', {
          tool: record.tool,
          outcome: record.outcome,
        });
        return;
      }
    } catch (error) {
      logger.error('Agent call audit write threw', {
        tool: record.tool,
        outcome: record.outcome,
        error: error instanceof Error ? error.name : typeof error,
      });
      return;
    }
    notifyRecorded();
  }

  function notifyRecorded(): void {
    try {
      options.onRecorded?.();
    } catch (error) {
      logger.warn('Agent activity broadcast failed', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }

  async function writeSummary(summary: RefusalSummary): Promise<void> {
    const key = windowKey(summary.host ?? '-', summary.reason);
    const latest = suppressed.get(key);
    suppressed.delete(key);
    if (!latest) return;
    await write({
      action: AGENT_CALL_ACTION,
      at: latest.at,
      host_id: latest.host_id,
      session_id: null,
      profile: latest.profile,
      tool: null,
      outcome: 'refused',
      reason: latest.reason,
      entity_ids_returned: [],
      params_hash: null,
      coalesced: summary.suppressed,
    });
  }

  return {
    async ready() {
      if (!getAuditLog()) return false;
      return hasher.ready();
    },

    async record(ctx: AgentDispatchContext, outcome: AgentCallOutcome) {
      // Validation refusals are recorded before the dispatcher's readiness
      // check, so the key may not be loaded yet.
      await hasher.ready();
      const classified = classify(outcome, hasher);
      if (classified.params_hash === null) {
        logger.warn('Agent call not recorded: params-hash key unavailable', {
          tool: classified.tool,
          outcome: classified.outcome,
        });
        return;
      }
      if (classified.outcome === 'refused' && classified.reason) {
        if (!coalescer.admit(ctx.host_id, classified.reason)) {
          suppressed.set(windowKey(ctx.host_id, classified.reason), {
            host_id: ctx.host_id,
            reason: classified.reason,
            at: ctx.at,
            profile: ctx.profile,
          });
          return;
        }
      }
      await write({
        action: AGENT_CALL_ACTION,
        at: ctx.at,
        host_id: ctx.host_id,
        session_id: ctx.session_id,
        profile: ctx.profile,
        ...classified,
      });
    },

    async flush() {
      coalescer.flushAll();
      // `write` never rejects, so neither does this.
      await Promise.all([...summaryWrites]);
    },
  };
}

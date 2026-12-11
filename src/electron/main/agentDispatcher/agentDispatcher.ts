// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent dispatcher (Story 70.2, AD-22): the one place in main that runs
 * an agent `call`. Every call goes through the same fixed pipeline:
 *
 *   validate → audit ready → rate limit → gate → scope → tool → response
 *   filter → limiter record → audit → marker
 *
 * - validate: the envelope `{ name: string, arguments?: object }` is parsed
 *   strictly (`INVALID_INPUT`); a name outside the served set is refused
 *   `NOT_AVAILABLE_TO_HOSTS` and stored as `tool: null`; the arguments are
 *   re-validated against the entry's Zod input (`INVALID_INPUT`) — the
 *   proxy is not a trust boundary, and the handler never sees an invalid
 *   argument.
 * - audit ready: a call the auditor cannot record (no sink, no HMAC key) is
 *   refused before its tool runs (fail closed, Story 71.2).
 * - rate limit, filter: injected seams (`dispatcherSeams.ts`); the limiter
 *   is 71.8's per-host limiter (`agentRateLimiter.ts`): a refusal is audited
 *   with the limiter's reason (`RATE_LIMITED` or `session_ceiling`), and a
 *   limiter throw fails closed as `RATE_LIMITED`, never `internal_error`;
 *   after the filter, the limiter records what the call returned (its
 *   ceilings), and a failure to record is logged only. The filter is
 *   72.4's grant response filter (redaction, Summaries Only, provenance,
 *   envelope); gate: the injected per-host gate
 *   (`hostGrantGate.ts`, Story 71.3: `mcp_enabled` → host grant → tool mode
 *   → profile; a gate throw fails closed); audit: the injected AD-25 auditor
 *   (`agentCallAuditor.ts`).
 * - scope (Story 72.5): the call's `AgentReadScope` is built (a failure to
 *   read privacy settings fails closed, like a seam throw), then every
 *   entity / relation id argument the entry declares is checked against it
 *   (`scopeCheck.ts`); an out-of-scope id gets the not-found text an unknown
 *   id gets, audited `failed` / `tool_error`, and the tool never runs.
 * - tool: the 69.3 `AGENT_TOOL_HANDLERS` factory, bound lazily, one instance
 *   per tool. A throw becomes a generic `isError` result with no error text,
 *   audited `failed` / `internal_error`; the connection stays open. Its
 *   call context carries the caller (77.1) and, Story 77.4, the tool's mode
 *   on the grant the gate admitted the call with (`admittedMode`).
 *
 * - marker (Story 72.4): every return carries `_meta: { via: "PersonalFLOW" }`.
 * - gate decided (Story 71.9): once the gate has decided a call, admitted,
 *   refused or thrown, the injected `onGateDecided` seam (the first-call
 *   notifier) is scheduled with `setImmediate`: never awaited, every throw
 *   or rejection logged, so the call's result and timing never depend on it.
 *
 * A call the ledger's full call queue refuses (Story 70.4) reaches
 * `refuseBusy` instead: audited `refused` / `queue_full`, marked, and no
 * seam or tool runs.
 *
 * Every outcome is audited, refusals and throws included. The auditor never
 * throws into the pipeline. The dispatcher never broadcasts: services emit
 * through `GraphChangePort`.
 */
import { setImmediate } from 'node:timers';
import * as z from 'zod/v4';
import {
  agentErrorResult,
  HANDLER_FAILED_MESSAGE,
  queueFullResult,
  rateLimitedResult,
  readAgentErrorCode,
  type AgentErrorResult,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentCatalogEntry, AgentToolName } from '../../../mcp/catalog';
import { AGENT_TOOL_HANDLERS } from '../../../mcp/catalog/handlers';
import { NOT_AVAILABLE_TO_HOSTS_MESSAGE } from '../../../mcp/catalog/registerCatalog';
import type {
  AgentHandlerServices,
  AgentToolCallContext,
  AgentToolCaller,
  AgentToolResult,
} from '../../../mcp/catalog/handlerTypes';
import { checkScopedArguments } from '../../../mcp/catalog/scopeCheck';
import { writeResultAuditReason } from '../../../mcp/catalog/writeResults';
import {
  lookupMatchingFor,
  withAgentMarker,
} from '../../../mcp/catalog/responseFilter';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type { AgentCallReason } from '../../../shared/agentSurface/agentCallAudit';
import { logger } from '../../../utils/logger';
import type {
  AgentLedgerCallContext,
  AgentLedgerCallHandler,
} from '../agentLedger/ledgerCallHandler';
import {
  allowAllRateLimiter,
  passThroughResponseFilter,
  type AgentCallAuditor,
  type AgentCallGate,
  type AgentCallOutcome,
  type AgentDispatchContext,
  type AgentRateLimiter,
  type AgentResponseFilter,
} from './dispatcherSeams';
import { findServedEntry, ledgerCatalog } from './ledgerCatalog';
import { AGENT_RATE_LIMITS } from './agentRateLimits';

/** A handler bound to its services; arguments are already validated. */
export type BoundAgentToolHandler = (
  args: unknown,
  context: AgentToolCallContext
) => Promise<AgentToolResult>;

/** Creates the handler for one tool from the pack. Tests inject stubs. */
export type AgentHandlerFactory = (
  entry: AgentCatalogEntry,
  services: AgentHandlerServices
) => BoundAgentToolHandler;

export interface CreateAgentDispatcherOptions {
  services: AgentHandlerServices;
  /**
   * The per-host limiter (`createAgentRateLimiter`, Story 71.8), injected by
   * `installAgentDispatcher`. Defaults to allow-all for pipeline tests.
   */
  limiter?: AgentRateLimiter;
  /**
   * The per-host gate (`createHostGrantGate`, Story 71.3). Required: there
   * is no interim default.
   */
  gate: AgentCallGate;
  filter?: AgentResponseFilter;
  /**
   * The AD-25 auditor (`createAgentCallAuditor`). Required: there is no
   * interim default, and a call it is not ready to record never runs.
   */
  auditor: AgentCallAuditor;
  /** Defaults to the entry's `AGENT_TOOL_HANDLERS` factory. */
  createHandler?: AgentHandlerFactory;
  /**
   * Story 71.9: called fire-and-forget for every call the gate decided
   * (`installAgentDispatcher` wires the first-call notifier). Never awaited.
   */
  onGateDecided?: (ctx: AgentDispatchContext) => void | Promise<void>;
}

export const INVALID_ENVELOPE_MESSAGE =
  'This tool call was malformed: it needs a tool name and, optionally, an arguments object.';

/** Re-exported: the text now lives in the shared agent-surface module. */
export { HANDLER_FAILED_MESSAGE };

const CallEnvelopeSchema = z
  .object({
    name: z.string(),
    arguments: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

/**
 * The default factory: the entry's 69.3 binding. The map is keyed by tool
 * name, so the lookup is total; arguments reach the handler only after the
 * entry's own schema has parsed them, which is what makes the widening to
 * `unknown` safe.
 */
export const defaultAgentHandlerFactory: AgentHandlerFactory = (
  entry,
  services
) => {
  const factory = AGENT_TOOL_HANDLERS[
    entry.name as AgentToolName
  ] as unknown as (pack: AgentHandlerServices) => BoundAgentToolHandler;
  return factory(services);
};

/** The `INVALID_INPUT` message: which arguments failed, never their values. */
function invalidArgumentsMessage(entry: AgentCatalogEntry, error: z.ZodError) {
  const paths = [
    ...new Set(
      error.issues.map((issue) =>
        issue.path.length > 0 ? issue.path.join('.') : '(arguments)'
      )
    ),
  ];
  return `Invalid arguments for "${entry.name}": ${paths.join(', ')}. Check the tool's input schema.`;
}

function genericFailure(): AgentToolResult {
  return {
    content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
    isError: true,
  };
}

/**
 * Story 77.1: who is calling, from the ledger session. A tool learns its
 * caller (provenance stamp, pending cap) from here, never from its
 * arguments.
 */
function callerOf(ctx: AgentDispatchContext): AgentToolCaller {
  return { host_id: ctx.host_id, session_id: ctx.session_id, at: ctx.at };
}

/**
 * The audit outcome of a tool that ran. Story 77.1: a proposal refused by
 * the pending cap is audited `refused` / `pending_cap`, though the tool ran.
 */
function ranOutcome(
  entry: AgentCatalogEntry,
  args: unknown,
  run: { result: AgentToolResult; threw: boolean }
): AgentCallOutcome {
  const capped = run.threw ? null : writeResultAuditReason(run.result);
  return {
    kind: 'tool',
    entry,
    args,
    result: run.result,
    status: toolStatus(run.threw, run.result.isError === true),
    ...(capped ? { reason: capped } : {}),
  };
}

/**
 * A pre-tool seam's refusal; `threw` when the seam itself failed (audited
 * `internal_error`) — except the limiter: a throwing limiter is refused with
 * `threw: false` on purpose, so it is audited `RATE_LIMITED` (Story 71.8).
 * `reason` overrides the reason read from the result's typed code (71.8's
 * `session_ceiling`).
 */
interface SeamRefusal {
  result: AgentToolResult;
  threw: boolean;
  reason?: AgentCallReason;
}

/** The audited status of a tool run: a throw wins over an error result. */
function toolStatus(
  threw: boolean,
  isError: boolean
): 'threw' | 'failed' | 'succeeded' {
  if (threw) return 'threw';
  return isError ? 'failed' : 'succeeded';
}

/**
 * Story 71.8: run the limiter. A refusal keeps the limiter's reason. A throw
 * fails closed as `RATE_LIMITED` (never `internal_error`): the error name is
 * logged, never its text, and the host is told to retry after one budget
 * window.
 */
async function checkLimiter(
  limiter: AgentRateLimiter,
  ctx: AgentDispatchContext,
  call: { entry: AgentCatalogEntry; args: unknown }
): Promise<SeamRefusal | null> {
  try {
    const refusal = await limiter.check(ctx, call.entry, call.args);
    return refusal
      ? { result: refusal.result, threw: false, reason: refusal.reason }
      : null;
  } catch (error) {
    logger.error('Agent dispatcher: seam failed', {
      seam: 'limiter',
      error: error instanceof Error ? error.name : typeof error,
    });
    return {
      result: rateLimitedResult(AGENT_RATE_LIMITS.budget_window_ms),
      threw: false,
      reason: 'RATE_LIMITED',
    };
  }
}

/**
 * Run the gate. A throw fails closed: the error name is logged, never its
 * text, and the call is refused with the generic failure result.
 */
async function checkSeam(
  seam: 'gate',
  check: () => Promise<AgentErrorResult | null>
): Promise<SeamRefusal | null> {
  try {
    const refusal = await check();
    return refusal ? { result: refusal, threw: false } : null;
  } catch (error) {
    logger.error('Agent dispatcher: seam failed', {
      seam,
      error: error instanceof Error ? error.name : typeof error,
    });
    return { result: genericFailure(), threw: true };
  }
}

/**
 * The audit outcome of a pre-tool refusal. Story 71.8: the reason is always
 * set when there is one to set — the seam's own (`session_ceiling`), else the
 * result's typed code.
 */
function refusalOutcome(
  entry: AgentCatalogEntry,
  args: unknown,
  refusal: SeamRefusal
): AgentCallOutcome {
  const reason = refusal.reason ?? readAgentErrorCode(refusal.result);
  return {
    kind: 'tool',
    entry,
    args,
    result: refusal.result,
    status: refusal.threw ? 'threw' : 'failed',
    ...(reason ? { reason } : {}),
  };
}

/**
 * Story 71.8: return the budget unit of a call the gate or the scope check
 * refused. A failure is logged only: the call is refused either way.
 */
async function releaseUnit(
  limiter: AgentRateLimiter,
  ctx: AgentDispatchContext,
  entry: AgentCatalogEntry
): Promise<void> {
  if (!limiter.release) return;
  try {
    await limiter.release(ctx, entry);
  } catch (error) {
    logger.error('Agent dispatcher: limiter release failed', {
      tool: entry.name,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

/**
 * Story 71.8: count what the call returned against its host's ceilings. The
 * result has already been produced, so a failure is logged only; the next
 * check fails closed if the store stays broken.
 */
async function recordUsage(
  limiter: AgentRateLimiter,
  ctx: AgentDispatchContext,
  call: {
    entry: AgentCatalogEntry;
    usage: { args: unknown; result: AgentToolResult };
  }
): Promise<void> {
  if (!limiter.record) return;
  try {
    await limiter.record(ctx, call.entry, call.usage);
  } catch (error) {
    logger.error('Agent dispatcher: limiter record failed', {
      tool: call.entry.name,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

/**
 * Story 72.5: build the call's agent read scope, then check every entity /
 * relation id argument the entry declares against it. A failure to read
 * privacy settings fails closed like a throwing seam; an out-of-scope id is
 * refused with the not-found result (audited `failed` / `tool_error`).
 */
async function scopeCall(
  services: AgentHandlerServices,
  entry: AgentCatalogEntry,
  args: unknown
): Promise<{ scope: AgentReadScope } | { refusal: SeamRefusal }> {
  try {
    const scope = services.agentReadService.buildScope();
    const outOfScope = await checkScopedArguments(
      entry,
      args,
      services.agentReadService,
      scope
    );
    return outOfScope
      ? { refusal: { result: outOfScope, threw: false } }
      : { scope };
  } catch (error) {
    logger.error('Agent dispatcher: seam failed', {
      seam: 'scope',
      error: error instanceof Error ? error.name : typeof error,
    });
    return { refusal: { result: genericFailure(), threw: true } };
  }
}

/**
 * Story 70.4: the ledger's call queue is full. The envelope is read
 * leniently, only to name the served tool in the audit record; no seam and
 * no tool runs. The refusal coalesces per `(host, queue_full)` like every
 * other refusal.
 */
async function refuseBusy(
  context: AgentLedgerCallContext,
  params: unknown,
  audit: (ctx: AgentDispatchContext, outcome: AgentCallOutcome) => Promise<void>
): Promise<AgentToolResult> {
  const ctx: AgentDispatchContext = {
    ...context,
    at: new Date().toISOString(),
  };
  const { name, arguments: args } = (
    typeof params === 'object' && params !== null ? params : {}
  ) as { name?: unknown; arguments?: unknown };
  const entry =
    typeof name === 'string' ? findServedEntry(ctx.profile, name) : null;
  // Hashed as the non-busy path would hash the same call.
  await audit(ctx, {
    kind: 'busy',
    entry,
    name: typeof name === 'string' ? name : null,
    args: typeof name === 'string' ? (args ?? {}) : params,
  });
  return withAgentMarker(queueFullResult());
}

function logGateDecidedFailure(
  ctx: AgentDispatchContext,
  error: unknown
): void {
  logger.error('Agent dispatcher: gate-decided notifier failed', {
    host_id: ctx.host_id,
    error: error instanceof Error ? error.message : String(error),
  });
}

/**
 * Story 71.9: run the gate-decided seam on a later turn (`setImmediate`),
 * never awaited, so even a slow synchronous notifier cannot delay the call.
 * A synchronous throw and a rejection are both logged; neither reaches it.
 */
function fireGateDecided(
  seam: CreateAgentDispatcherOptions['onGateDecided'],
  ctx: AgentDispatchContext
): void {
  if (!seam) return;
  setImmediate(() => {
    try {
      const pending = seam(ctx);
      if (pending) {
        void pending.catch((error: unknown) =>
          logGateDecidedFailure(ctx, error)
        );
      }
    } catch (error) {
      logGateDecidedFailure(ctx, error);
    }
  });
}

/**
 * Fail closed: a call the auditor cannot record (no sink, no HMAC key)
 * never runs. Nothing can be written, so the refusal is logged.
 */
async function auditorReady(
  auditor: AgentCallAuditor,
  entry: AgentCatalogEntry
): Promise<boolean> {
  let ready = false;
  try {
    ready = await auditor.ready();
  } catch (error) {
    logger.error('Agent dispatcher: audit readiness check failed', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
  if (!ready) {
    logger.warn('Agent dispatcher: audit unavailable, call refused', {
      tool: entry.name,
    });
  }
  return ready;
}

/** Build the ledger call handler that serves agent tools from main. */
export function createAgentDispatcher(
  options: CreateAgentDispatcherOptions
): AgentLedgerCallHandler {
  const limiter = options.limiter ?? allowAllRateLimiter;
  const filter = options.filter ?? passThroughResponseFilter;
  const { services, gate, auditor } = options;
  const createHandler = options.createHandler ?? defaultAgentHandlerFactory;
  const bound = new Map<string, BoundAgentToolHandler>();

  function handlerFor(entry: AgentCatalogEntry): BoundAgentToolHandler {
    let handler = bound.get(entry.name);
    if (!handler) {
      handler = createHandler(entry, services);
      bound.set(entry.name, handler);
    }
    return handler;
  }

  async function audit(
    ctx: AgentDispatchContext,
    outcome: AgentCallOutcome
  ): Promise<void> {
    try {
      await auditor.record(ctx, outcome);
    } catch (error) {
      logger.error('Agent dispatcher: audit failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function refuse(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry,
    args: unknown,
    refusal: SeamRefusal
  ): Promise<AgentToolResult> {
    await audit(ctx, refusalOutcome(entry, args, refusal));
    return refusal.result;
  }

  /** A refusal after the limiter admitted the call: its unit is returned. */
  const refuseAdmitted: typeof refuse = async (ctx, entry, args, refusal) => {
    await releaseUnit(limiter, ctx, entry);
    return refuse(ctx, entry, args, refusal);
  };

  /** Tool then filter; a throw in either is a generic failure. */
  async function runTool(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry,
    call: { args: unknown; scope: AgentReadScope }
  ): Promise<{ result: AgentToolResult; threw: boolean }> {
    try {
      const mode = gate.admittedMode?.(ctx, entry);
      const settings = filter.settingsFor?.(ctx);
      const raw = await handlerFor(entry)(call.args, {
        scope: call.scope,
        caller: callerOf(ctx),
        ...(mode ? { mode } : {}),
        ...(settings ? { contact_lookup: lookupMatchingFor(settings) } : {}),
      });
      return { result: await filter.apply(ctx, entry, raw), threw: false };
    } catch (error) {
      // The message stays in main: it can carry SQL, paths or contact data.
      logger.error('Agent dispatcher: tool failed', {
        tool: entry.name,
        error: error instanceof Error ? error.name : typeof error,
      });
      return { result: genericFailure(), threw: true };
    }
  }

  async function dispatch(
    context: AgentLedgerCallContext,
    params: unknown
  ): Promise<AgentToolResult> {
    const ctx: AgentDispatchContext = {
      ...context,
      at: new Date().toISOString(),
    };

    // 1. Validate: envelope, served name, arguments.
    const envelope = CallEnvelopeSchema.safeParse(params);
    if (!envelope.success) {
      await audit(ctx, { kind: 'invalid_envelope', params });
      return agentErrorResult('INVALID_INPUT', INVALID_ENVELOPE_MESSAGE);
    }
    const { name, arguments: rawArgs = {} } = envelope.data;
    const entry = findServedEntry(ctx.profile, name);
    if (!entry) {
      await audit(ctx, { kind: 'unavailable', name, args: rawArgs });
      return agentErrorResult(
        'NOT_AVAILABLE_TO_HOSTS',
        NOT_AVAILABLE_TO_HOSTS_MESSAGE
      );
    }
    const parsed = entry.input.safeParse(rawArgs);
    if (!parsed.success) {
      const invalid = agentErrorResult(
        'INVALID_INPUT',
        invalidArgumentsMessage(entry, parsed.error)
      );
      await audit(ctx, {
        kind: 'tool',
        entry,
        args: rawArgs,
        result: invalid,
        status: 'invalid',
      });
      return invalid;
    }

    // 2. Audit ready: no record possible, no call (fail closed).
    if (!(await auditorReady(auditor, entry))) return genericFailure();

    // 3. Rate limit (Story 71.8: fails closed as RATE_LIMITED).
    const limited = await checkLimiter(limiter, ctx, {
      entry,
      args: parsed.data,
    });
    if (limited) return refuse(ctx, entry, rawArgs, limited);

    // 4. Gate.
    const refused = await checkSeam('gate', () => gate.check(ctx, entry));
    fireGateDecided(options.onGateDecided, ctx);
    if (refused) return refuseAdmitted(ctx, entry, rawArgs, refused);

    // 5. Scope: build it, then check every declared id argument against it.
    const scoped = await scopeCall(services, entry, parsed.data);
    if ('refusal' in scoped) {
      return refuseAdmitted(ctx, entry, rawArgs, scoped.refusal);
    }
    const { scope } = scoped;

    // 6-7. Tool, then response filter.
    const { result, threw } = await runTool(ctx, entry, {
      args: parsed.data,
      scope,
    });

    // 8. Count the filtered result against the host's ceilings.
    await recordUsage(limiter, ctx, {
      entry,
      usage: { args: parsed.data, result },
    });

    // 9. Audit.
    await audit(ctx, ranOutcome(entry, rawArgs, { result, threw }));
    return result;
  }

  /**
   * Story 72.4: every return, refusals and failures included, carries the
   * "via PersonalFLOW" `_meta` marker. Audits read the unmarked result.
   */
  async function call(
    context: AgentLedgerCallContext,
    params: unknown
  ): Promise<AgentToolResult> {
    return withAgentMarker(await dispatch(context, params));
  }

  return {
    catalog: (context) => Promise.resolve(ledgerCatalog(context.profile)),
    call,
    refuseBusy: (context, params) => refuseBusy(context, params, audit),
    flush: () => auditor.flush?.(),
  };
}

// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent dispatcher (Story 70.2, AD-22): the one place in main that runs
 * an agent `call`. Every call goes through the same fixed pipeline:
 *
 *   validate → audit ready → rate limit → gate → tool → response filter →
 *   audit
 *
 * - validate: the envelope `{ name: string, arguments?: object }` is parsed
 *   strictly (`INVALID_INPUT`); a name outside the served set is refused
 *   `NOT_AVAILABLE_TO_HOSTS` and stored as `tool: null`; the arguments are
 *   re-validated against the entry's Zod input (`INVALID_INPUT`) — the
 *   proxy is not a trust boundary, and the handler never sees an invalid
 *   argument.
 * - audit ready: a call the auditor cannot record (no sink, no HMAC key) is
 *   refused before its tool runs (fail closed, Story 71.2).
 * - rate limit, gate, filter: injected seams with interim defaults
 *   (`dispatcherSeams.ts`); audit: the injected AD-25 auditor
 *   (`agentCallAuditor.ts`).
 * - tool: the 69.3 `AGENT_TOOL_HANDLERS` factory, bound lazily, one instance
 *   per tool. A throw becomes a generic `isError` result with no error text,
 *   audited `failed` / `internal_error`; the connection stays open.
 *
 * Every outcome is audited, refusals and throws included. The auditor never
 * throws into the pipeline. The dispatcher never broadcasts: services emit
 * through `GraphChangePort`.
 */
import * as z from 'zod/v4';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentCatalogEntry, AgentToolName } from '../../../mcp/catalog';
import { AGENT_TOOL_HANDLERS } from '../../../mcp/catalog/handlers';
import { NOT_AVAILABLE_TO_HOSTS_MESSAGE } from '../../../mcp/catalog/registerCatalog';
import type {
  AgentHandlerServices,
  AgentToolResult,
} from '../../../mcp/catalog/handlerTypes';
import { logger } from '../../../utils/logger';
import type {
  AgentLedgerCallContext,
  AgentLedgerCallHandler,
} from '../agentLedger/ledgerCallHandler';
import type { SettingsService } from '../../../services/kg/SettingsService';
import {
  allowAllRateLimiter,
  createInterimCallGate,
  passThroughResponseFilter,
  type AgentCallAuditor,
  type AgentCallGate,
  type AgentCallOutcome,
  type AgentDispatchContext,
  type AgentRateLimiter,
  type AgentResponseFilter,
} from './dispatcherSeams';
import { findServedEntry, ledgerCatalog } from './ledgerCatalog';

/** A handler bound to its services; arguments are already validated. */
export type BoundAgentToolHandler = (args: unknown) => Promise<AgentToolResult>;

/** Creates the handler for one tool from the pack. Tests inject stubs. */
export type AgentHandlerFactory = (
  entry: AgentCatalogEntry,
  services: AgentHandlerServices
) => BoundAgentToolHandler;

export interface CreateAgentDispatcherOptions {
  services: AgentHandlerServices;
  limiter?: AgentRateLimiter;
  /** Defaults to the interim gate over `getSettingsService`. */
  gate?: AgentCallGate;
  filter?: AgentResponseFilter;
  /**
   * The AD-25 auditor (`createAgentCallAuditor`). Required: there is no
   * interim default, and a call it is not ready to record never runs.
   */
  auditor: AgentCallAuditor;
  /**
   * Where the interim gate reads `mcp_enabled` and consent. Omitted, the
   * default gate refuses every call `MCP_DISABLED` (fail closed).
   */
  getSettingsService?: () => SettingsService | null;
  /** Defaults to the entry's `AGENT_TOOL_HANDLERS` factory. */
  createHandler?: AgentHandlerFactory;
}

export const INVALID_ENVELOPE_MESSAGE =
  'This tool call was malformed: it needs a tool name and, optionally, an arguments object.';

export const HANDLER_FAILED_MESSAGE =
  'PersonalFLOW could not complete this tool call. Try again; if it keeps failing, tell the user.';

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

/** A pre-tool seam's refusal; `threw` when the seam itself failed. */
interface SeamRefusal {
  result: AgentToolResult;
  threw: boolean;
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
 * Run a pre-tool seam (limiter, gate). A throw fails closed: the error name
 * is logged, never its text, and the call is refused with the generic
 * failure result.
 */
async function checkSeam(
  seam: 'limiter' | 'gate',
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

/** Build the ledger call handler that serves agent tools from main. */
export function createAgentDispatcher(
  options: CreateAgentDispatcherOptions
): AgentLedgerCallHandler {
  const limiter = options.limiter ?? allowAllRateLimiter;
  const filter = options.filter ?? passThroughResponseFilter;
  const { services } = options;
  const gate =
    options.gate ??
    createInterimCallGate(options.getSettingsService ?? (() => null));
  const { auditor } = options;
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

  /**
   * Fail closed: a call the auditor cannot record (no sink, no HMAC key)
   * never runs. Nothing can be written, so the refusal is logged.
   */
  async function auditorReady(entry: AgentCatalogEntry): Promise<boolean> {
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

  async function refuse(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry,
    args: unknown,
    refusal: SeamRefusal
  ): Promise<AgentToolResult> {
    await audit(ctx, {
      kind: 'tool',
      entry,
      args,
      result: refusal.result,
      status: refusal.threw ? 'threw' : 'failed',
    });
    return refusal.result;
  }

  /** Tool then filter; a throw in either is a generic failure. */
  async function runTool(
    ctx: AgentDispatchContext,
    entry: AgentCatalogEntry,
    args: unknown
  ): Promise<{ result: AgentToolResult; threw: boolean }> {
    try {
      const raw = await handlerFor(entry)(args);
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

  async function call(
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
    if (!(await auditorReady(entry))) return genericFailure();

    // 3. Rate limit.
    const limited = await checkSeam('limiter', () => limiter.check(ctx, entry));
    if (limited) return refuse(ctx, entry, rawArgs, limited);

    // 4. Gate.
    const refused = await checkSeam('gate', () => gate.check(ctx, entry));
    if (refused) return refuse(ctx, entry, rawArgs, refused);

    // 5-6. Tool, then response filter.
    const { result, threw } = await runTool(ctx, entry, parsed.data);

    // 7. Audit.
    await audit(ctx, {
      kind: 'tool',
      entry,
      args: rawArgs,
      result,
      status: toolStatus(threw, result.isError === true),
    });
    return result;
  }

  return {
    catalog: (context) => Promise.resolve(ledgerCatalog(context.profile)),
    call,
    flush: () => auditor.flush?.(),
  };
}

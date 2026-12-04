// SPDX-License-Identifier: EUPL-1.2
/**
 * The per-host agent rate limiter (Story 71.8): the dispatcher's limiter
 * seam, checked after validation and before the consent gate.
 *
 * - Budget: one sliding-minute budget per host, shared by all its sessions
 *   (read-class tools draw on the read budget, write and propose-only tools
 *   on the write budget). A call admitted by {@link AgentRateLimiter.check}
 *   takes one unit at once, so concurrent calls cannot overrun the budget;
 *   {@link AgentRateLimiter.release} returns it when the gate or the scope
 *   check then refuses the call.
 *   A refusal carries `retry_after_ms`: when the oldest counted call leaves
 *   the window, rounded up to whole seconds.
 * - Ceilings: distinct entity ids returned, UTF-8 bytes of the filtered
 *   responses and traversal calls, counted per host by
 *   {@link AgentRateLimiter.record} after the call ran, over a rolling
 *   24-hour window. A host at or over a ceiling is refused before the call
 *   (reason `session_ceiling`); the call that crosses a ceiling completes,
 *   since a ceiling cannot be known before the call runs. The traversal
 *   ceiling refuses traversals only.
 *
 * State lives in a per-host store owned by the dispatcher install, never by
 * a session: a reconnect continues from the host's counts. The default store
 * is in memory, so every count clears on app restart. A throwing store
 * propagates; the dispatcher then fails closed as `RATE_LIMITED`.
 */
import {
  rateLimitedResult,
  sessionCeilingResult,
  type AssistantHostId,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentCatalogEntry, AgentToolName } from '../../../mcp/catalog';
import type { AgentToolResult } from '../../../mcp/catalog/handlerTypes';
import {
  AGENT_RATE_LIMITS,
  AGENT_TRAVERSAL_TOOLS,
  type AgentRateLimits,
} from './agentRateLimits';
import type {
  AgentRateLimiter,
  AgentRateLimitRefusal,
} from './dispatcherSeams';
import { extractReturnedEntityIds } from './returnedEntityIds';

/** One host's counts. Every list is in recording order (oldest first). */
export interface HostUsage {
  /** Times of the read-class calls in the budget window. */
  reads: number[];
  /** Times of the write and propose-only calls in the budget window. */
  writes: number[];
  /** Distinct returned entity ids, each with the time it was first counted. */
  entities: Map<string, number>;
  /** The filtered responses' byte counts, with the time each was counted. */
  responses: { at: number; bytes: number }[];
  /** The sum of `responses[*].bytes`. */
  response_bytes: number;
  /** Times of the traversal calls in the ceiling window. */
  traversals: number[];
}

/** Where the limiter keeps each host's counts. Tests inject faults here. */
export interface AgentRateLimitStore {
  /** The host's counts, created empty on first use. */
  usage(host: AssistantHostId): HostUsage;
}

export function emptyHostUsage(): HostUsage {
  return {
    reads: [],
    writes: [],
    entities: new Map(),
    responses: [],
    response_bytes: 0,
    traversals: [],
  };
}

/** The default store: in memory, one entry per host, cleared on restart. */
export function createMemoryRateLimitStore(): AgentRateLimitStore {
  const hosts = new Map<AssistantHostId, HostUsage>();
  return {
    usage(host) {
      let usage = hosts.get(host);
      if (!usage) {
        usage = emptyHostUsage();
        hosts.set(host, usage);
      }
      return usage;
    },
  };
}

export interface CreateAgentRateLimiterOptions {
  /** Defaults to a fresh in-memory store. */
  store?: AgentRateLimitStore;
  /**
   * Clock in ms (tests). Defaults to a monotonic clock, so a wall-clock step
   * backwards cannot leave counts in the future that never prune.
   */
  now?: () => number;
  /** Overrides of {@link AGENT_RATE_LIMITS} (tests). */
  limits?: Partial<AgentRateLimits>;
}

/** A traversal: a traversal tool, or any call with `include_relations: true`. */
export function isTraversalCall(
  entry: Pick<AgentCatalogEntry, 'name'>,
  args: unknown
): boolean {
  if (AGENT_TRAVERSAL_TOOLS.has(entry.name)) return true;
  return (
    typeof args === 'object' &&
    args !== null &&
    (args as { include_relations?: unknown }).include_relations === true
  );
}

/** The UTF-8 length of a result's text blocks. */
export function responseBytes(result: AgentToolResult): number {
  let bytes = 0;
  for (const block of result.content) {
    const text = (block as { text?: unknown }).text;
    if (typeof text === 'string') bytes += Buffer.byteLength(text, 'utf8');
  }
  return bytes;
}

/** Drops the leading times that have left a window ending at `now`. */
function pruneTimes(times: number[], windowMs: number, now: number): void {
  let leaving = 0;
  while (leaving < times.length && times[leaving] + windowMs <= now) {
    leaving += 1;
  }
  if (leaving > 0) times.splice(0, leaving);
}

function prune(usage: HostUsage, limits: AgentRateLimits, now: number): void {
  pruneTimes(usage.reads, limits.budget_window_ms, now);
  pruneTimes(usage.writes, limits.budget_window_ms, now);
  pruneTimes(usage.traversals, limits.ceiling_window_ms, now);
  for (const [id, at] of usage.entities) {
    if (at + limits.ceiling_window_ms > now) break;
    usage.entities.delete(id);
  }
  let leaving = 0;
  while (
    leaving < usage.responses.length &&
    usage.responses[leaving].at + limits.ceiling_window_ms <= now
  ) {
    usage.response_bytes -= usage.responses[leaving].bytes;
    leaving += 1;
  }
  if (leaving > 0) usage.responses.splice(0, leaving);
}

/**
 * When a count list at or over `max` drops back under it: the time the
 * `(length - max + 1)`-th oldest count leaves the window. Null when under.
 */
function freesAt(
  times: readonly number[],
  max: number,
  windowMs: number
): number | null {
  if (times.length < max) return null;
  return times[times.length - max] + windowMs;
}

/** When the response bytes drop back under the ceiling. Null when under. */
function bytesFreeAt(usage: HostUsage, limits: AgentRateLimits): number | null {
  if (usage.response_bytes < limits.max_response_bytes) return null;
  let remaining = usage.response_bytes;
  for (const response of usage.responses) {
    remaining -= response.bytes;
    if (remaining < limits.max_response_bytes) {
      return response.at + limits.ceiling_window_ms;
    }
  }
  // Unreachable while `response_bytes` is the sum of `responses`.
  return (usage.responses.at(-1)?.at ?? 0) + limits.ceiling_window_ms;
}

/** The latest time any ceiling this call is bound by frees; null when none. */
function ceilingFreesAt(
  usage: HostUsage,
  limits: AgentRateLimits,
  traversal: boolean
): number | null {
  const candidates = [
    freesAt(
      [...usage.entities.values()],
      limits.max_distinct_entities,
      limits.ceiling_window_ms
    ),
    bytesFreeAt(usage, limits),
    traversal
      ? freesAt(
          usage.traversals,
          limits.max_traversals,
          limits.ceiling_window_ms
        )
      : null,
  ].filter((at): at is number => at !== null);
  return candidates.length > 0 ? Math.max(...candidates) : null;
}

/** Monotonic milliseconds: immune to wall-clock changes. */
function monotonicNow(): number {
  return performance.timeOrigin + performance.now();
}

export function createAgentRateLimiter(
  options: CreateAgentRateLimiterOptions = {}
): AgentRateLimiter {
  const store = options.store ?? createMemoryRateLimitStore();
  const now = options.now ?? monotonicNow;
  const limits: AgentRateLimits = { ...AGENT_RATE_LIMITS, ...options.limits };

  return {
    check(ctx, entry, args): Promise<AgentRateLimitRefusal | null> {
      const at = now();
      const usage = store.usage(ctx.host_id);
      prune(usage, limits, at);

      const ceiling = ceilingFreesAt(
        usage,
        limits,
        isTraversalCall(entry, args)
      );
      if (ceiling !== null) {
        return Promise.resolve({
          result: sessionCeilingResult(ceiling - at),
          reason: 'session_ceiling',
        });
      }

      const isRead = entry.class === 'read';
      const budget = isRead ? usage.reads : usage.writes;
      const max = isRead ? limits.read_per_window : limits.write_per_window;
      const frees = freesAt(budget, max, limits.budget_window_ms);
      if (frees !== null) {
        return Promise.resolve({
          result: rateLimitedResult(frees - at),
          reason: 'RATE_LIMITED',
        });
      }
      budget.push(at);
      return Promise.resolve(null);
    },

    record(ctx, entry, { args, result }): Promise<void> {
      const at = now();
      const usage = store.usage(ctx.host_id);
      prune(usage, limits, at);
      if (isTraversalCall(entry, args)) usage.traversals.push(at);
      const bytes = responseBytes(result);
      usage.responses.push({ at, bytes });
      usage.response_bytes += bytes;
      for (const id of extractReturnedEntityIds(
        entry.name as AgentToolName,
        result
      )) {
        if (!usage.entities.has(id)) usage.entities.set(id, at);
      }
      return Promise.resolve();
    },

    release(ctx, entry): Promise<void> {
      const usage = store.usage(ctx.host_id);
      // Drop the newest unit of the call's class: never older than the
      // call's own unit, so the budget is never freed earlier than it was.
      (entry.class === 'read' ? usage.reads : usage.writes).pop();
      return Promise.resolve();
    },
  };
}

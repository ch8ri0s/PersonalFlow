// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger-wide agent call queue (Story 70.4). One instance per ledger
 * server.
 *
 * - Each session has its own FIFO lane: its calls run one at a time, in the
 *   order they arrived, with one event-loop turn between two calls, so lanes
 *   of different sessions interleave at those yields.
 * - {@link MAX_PENDING_AGENT_CALLS} caps pending calls (queued plus
 *   executing) across every session. A slot is taken when a call is admitted
 *   and released when it finishes (success or throw) or is dropped. A call
 *   over the cap is not queued: {@link AgentCallQueue.tryEnqueue} returns
 *   false and the caller answers it at once.
 * - {@link AgentCallQueue.dropSession} answers, then discards, a session's
 *   queued calls (each through its refusal callback, Story 70.6); a call
 *   already executing completes. {@link AgentCallQueue.whenIdle} resolves
 *   once that call has finished, so turning access off can drain before the
 *   sessions close.
 *
 * There is no per-host share and no global execution limit: one host can
 * hold every slot (named residual, Story 71.8).
 */
import { logger } from '../../../utils/logger';
import { yieldToEventLoop } from '../../../utils/yieldToEventLoop';

/** The one bound on pending agent calls, queued plus executing. */
export const MAX_PENDING_AGENT_CALLS = 32;

/** A unit of work: runs the call and writes its reply. Must not reject. */
export type QueuedAgentCall = () => Promise<void>;

/**
 * Answers a queued call that will never run (Story 70.6). Called when its
 * session's queued calls are dropped. A throw is logged and ignored.
 */
export type QueuedCallRefusal = () => void;

interface QueuedEntry {
  readonly run: QueuedAgentCall;
  readonly refuse: QueuedCallRefusal | undefined;
}

interface Lane {
  readonly calls: QueuedEntry[];
  running: boolean;
  /** True only while one of its calls is executing (not during the yield). */
  executing: boolean;
  /** Resolved when the lane stops running. */
  readonly idleWaiters: Array<() => void>;
}

export interface AgentCallQueueOptions {
  /** Override of the bound (tests). */
  maxPending?: number;
}

export class AgentCallQueue {
  private readonly lanes = new Map<string, Lane>();
  private readonly maxPending: number;
  private pendingCount = 0;

  constructor(options: AgentCallQueueOptions = {}) {
    this.maxPending = options.maxPending ?? MAX_PENDING_AGENT_CALLS;
  }

  /** Calls queued or executing, across every session. */
  get pending(): number {
    return this.pendingCount;
  }

  /**
   * Admits `call` into `session_id`'s lane and takes a slot. Returns false,
   * without queueing, when every slot is taken. `refuse` answers the call if
   * it is dropped before it runs.
   */
  tryEnqueue(
    session_id: string,
    call: QueuedAgentCall,
    refuse?: QueuedCallRefusal
  ): boolean {
    if (this.pendingCount >= this.maxPending) return false;
    this.pendingCount += 1;
    let lane = this.lanes.get(session_id);
    if (!lane) {
      lane = { calls: [], running: false, executing: false, idleWaiters: [] };
      this.lanes.set(session_id, lane);
    }
    lane.calls.push({ run: call, refuse });
    if (!lane.running) void this.drain(session_id, lane);
    return true;
  }

  /** True while one of `session_id`'s calls is executing. */
  isExecuting(session_id: string): boolean {
    return this.lanes.get(session_id)?.executing ?? false;
  }

  /**
   * Resolves once `session_id`'s lane has stopped running: nothing executing
   * and nothing queued. Resolves at once when it has no running lane.
   */
  whenIdle(session_id: string): Promise<void> {
    const lane = this.lanes.get(session_id);
    if (!lane?.running) return Promise.resolve();
    return new Promise((resolve) => lane.idleWaiters.push(resolve));
  }

  /**
   * Answers `session_id`'s queued calls through their refusal callbacks, then
   * drops them and releases their slots. A call that is executing keeps its
   * slot until it completes. Returns the number of calls dropped.
   */
  dropSession(session_id: string): number {
    const lane = this.lanes.get(session_id);
    if (!lane) return 0;
    const dropped = lane.calls.splice(0);
    this.pendingCount -= dropped.length;
    if (!lane.running) this.lanes.delete(session_id);
    for (const entry of dropped) refuseQuietly(entry);
    if (dropped.length > 0) {
      logger.debug('Agent ledger: dropped queued calls of a session', {
        dropped: dropped.length,
      });
    }
    return dropped.length;
  }

  private async drain(session_id: string, lane: Lane): Promise<void> {
    lane.running = true;
    let entry = lane.calls.shift();
    while (entry) {
      lane.executing = true;
      try {
        await entry.run();
      } catch (error) {
        logger.error('Agent ledger: queued call threw', {
          error: error instanceof Error ? error.name : typeof error,
        });
      }
      lane.executing = false;
      this.pendingCount -= 1;
      // One event-loop turn between two calls of a lane.
      await yieldToEventLoop();
      entry = lane.calls.shift();
    }
    lane.running = false;
    if (this.lanes.get(session_id) === lane) this.lanes.delete(session_id);
    for (const resolve of lane.idleWaiters.splice(0)) resolve();
  }
}

function refuseQuietly(entry: QueuedEntry): void {
  try {
    entry.refuse?.();
  } catch (error) {
    logger.error('Agent ledger: queued call refusal threw', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

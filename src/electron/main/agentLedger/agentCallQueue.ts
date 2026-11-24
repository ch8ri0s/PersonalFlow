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
 * - {@link AgentCallQueue.dropSession} discards a closed session's queued
 *   calls; a call already executing completes.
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

interface Lane {
  readonly calls: QueuedAgentCall[];
  running: boolean;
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
   * without queueing, when every slot is taken.
   */
  tryEnqueue(session_id: string, call: QueuedAgentCall): boolean {
    if (this.pendingCount >= this.maxPending) return false;
    this.pendingCount += 1;
    let lane = this.lanes.get(session_id);
    if (!lane) {
      lane = { calls: [], running: false };
      this.lanes.set(session_id, lane);
    }
    lane.calls.push(call);
    if (!lane.running) void this.drain(session_id, lane);
    return true;
  }

  /**
   * Drops `session_id`'s queued calls and releases their slots. A call that
   * is executing keeps its slot until it completes. Returns the number of
   * calls dropped.
   */
  dropSession(session_id: string): number {
    const lane = this.lanes.get(session_id);
    if (!lane) return 0;
    const dropped = lane.calls.splice(0).length;
    this.pendingCount -= dropped;
    if (!lane.running) this.lanes.delete(session_id);
    if (dropped > 0) {
      logger.debug('Agent ledger: dropped queued calls of a closed session', {
        dropped,
      });
    }
    return dropped;
  }

  private async drain(session_id: string, lane: Lane): Promise<void> {
    lane.running = true;
    let call = lane.calls.shift();
    while (call) {
      try {
        await call();
      } catch (error) {
        logger.error('Agent ledger: queued call threw', {
          error: error instanceof Error ? error.name : typeof error,
        });
      }
      this.pendingCount -= 1;
      // One event-loop turn between two calls of a lane.
      await yieldToEventLoop();
      call = lane.calls.shift();
    }
    lane.running = false;
    if (this.lanes.get(session_id) === lane) this.lanes.delete(session_id);
  }
}

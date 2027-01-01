// SPDX-License-Identifier: EUPL-1.2
/**
 * The per-host agent rate limiter (Story 71.8): sliding-minute budgets
 * shared by a host's sessions, the rolling 24-hour ceilings, the traversal
 * rule and the retry hints. The dispatcher-level rows (audit, fail closed,
 * reconnect through the pipeline) live in `agentDispatcher.limiter.test.ts`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createAgentRateLimiter,
  createMemoryRateLimitStore,
  isTraversalCall,
  responseBytes,
} from '../../../../../src/electron/main/agentDispatcher/agentRateLimiter';
import { AGENT_RATE_LIMITS } from '../../../../../src/electron/main/agentDispatcher/agentRateLimits';
import { MAX_RETURNED_ENTITY_IDS } from '../../../../../src/electron/main/agentDispatcher/returnedEntityIds';
import type {
  AgentDispatchContext,
  AgentRateLimiter,
} from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import {
  getCatalogEntry,
  type AgentCatalogEntry,
} from '../../../../../src/mcp/catalog';
import type { AgentToolResult } from '../../../../../src/mcp/catalog/handlerTypes';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { parseText } from './dispatcherTestKit';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function ctx(
  host: AgentDispatchContext['host_id'] = 'claude-code',
  session = 'session-1'
): AgentDispatchContext {
  return {
    host_id: host,
    session_id: session,
    profile: 'full',
    at: '2026-11-26T00:00:00.000Z',
  };
}

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

function text(body: unknown): AgentToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(body) }] };
}

/** A `find-contacts` payload returning the given ids. */
function contacts(ids: string[]): AgentToolResult {
  return text({ contacts: ids.map((id) => ({ id })) });
}

const READ = getCatalogEntry('find-contacts');
const WRITE = getCatalogEntry('add-contact');
const PROPOSE = getCatalogEntry('propose-contact');

describe('createAgentRateLimiter', () => {
  let clock: number;
  let limiter: AgentRateLimiter;

  beforeEach(() => {
    clock = 1_000_000;
    limiter = createAgentRateLimiter({ now: () => clock });
  });

  async function admit(
    entry: AgentCatalogEntry,
    times: number,
    context = ctx()
  ): Promise<void> {
    for (let i = 0; i < times; i += 1) {
      expect(await limiter.check(context, entry, {})).toBeNull();
    }
  }

  /**
   * Record `ids` as returned, at most {@link MAX_RETURNED_ENTITY_IDS} per
   * call (the most one response is counted for), as real pages would.
   */
  async function recordIds(ids: string[], context = ctx()): Promise<void> {
    for (let i = 0; i < ids.length; i += MAX_RETURNED_ENTITY_IDS) {
      await limiter.record!(context, READ, {
        args: {},
        result: contacts(ids.slice(i, i + MAX_RETURNED_ENTITY_IDS)),
      });
    }
  }

  function retryAfter(refusal: { result: unknown } | null): number {
    return (parseText(refusal!.result) as { error: { retry_after_ms: number } })
      .error.retry_after_ms;
  }

  describe('budget', () => {
    it('under budget: 59 reads all run', async () => {
      await admit(READ, 59);
    });

    it('read budget: the 61st read in a minute is RATE_LIMITED with a retry hint', async () => {
      await admit(READ, 60);
      const refusal = await limiter.check(ctx(), READ, {});
      expect(refusal?.reason).toBe('RATE_LIMITED');
      expect(readAgentErrorCode(refusal?.result)).toBe('RATE_LIMITED');
      expect(retryAfter(refusal)).toBe(MINUTE);
    });

    it('the retry hint is when the oldest counted call leaves, rounded up to whole seconds', async () => {
      await admit(READ, 1);
      clock += 10_500;
      await admit(READ, 59);
      clock += 1;
      const refusal = await limiter.check(ctx(), READ, {});
      // Oldest leaves at +60 000; now is +10 501: 49 499 ms → 50 s.
      expect(retryAfter(refusal)).toBe(50_000);
    });

    it('write budget: the 21st write is refused while reads still run', async () => {
      await admit(WRITE, 20);
      expect((await limiter.check(ctx(), WRITE, {}))?.reason).toBe(
        'RATE_LIMITED'
      );
      await admit(READ, 1);
    });

    it('propose-only tools draw on the write budget', async () => {
      await admit(WRITE, 19);
      await admit(PROPOSE, 1);
      expect((await limiter.check(ctx(), PROPOSE, {}))?.reason).toBe(
        'RATE_LIMITED'
      );
    });

    it('shared budget: two sessions of one host are capped together; another host is unaffected', async () => {
      await admit(READ, 30, ctx('claude-code', 'a'));
      await admit(READ, 30, ctx('claude-code', 'b'));
      expect(
        (await limiter.check(ctx('claude-code', 'a'), READ, {}))?.reason
      ).toBe('RATE_LIMITED');
      expect(
        (await limiter.check(ctx('claude-code', 'b'), READ, {}))?.reason
      ).toBe('RATE_LIMITED');
      await admit(READ, 60, ctx('codex-cli', 'c'));
    });

    it('reconnect: a new session of a host at 60 reads is still refused', async () => {
      await admit(READ, 60, ctx('claude-code', 'old'));
      expect(
        (await limiter.check(ctx('claude-code', 'new'), READ, {}))?.reason
      ).toBe('RATE_LIMITED');
    });

    it('window frees: 60 s after the oldest counted call the next read runs', async () => {
      await admit(READ, 60);
      clock += MINUTE - 1;
      expect(await limiter.check(ctx(), READ, {})).not.toBeNull();
      clock += 1;
      await admit(READ, 1);
    });

    it('release returns the unit check took', async () => {
      await admit(READ, 60);
      expect(await limiter.check(ctx(), READ, {})).not.toBeNull();
      await limiter.release!(ctx(), READ);
      // A new session of the same host gets the freed unit.
      await admit(READ, 1, ctx('claude-code', 'session-2'));
      expect(await limiter.check(ctx(), READ, {})).not.toBeNull();
    });

    it('release returns a unit of the call class only', async () => {
      await admit(WRITE, 20);
      await limiter.release!(ctx(), READ);
      expect((await limiter.check(ctx(), WRITE, {}))?.reason).toBe(
        'RATE_LIMITED'
      );
      await limiter.release!(ctx(), PROPOSE);
      await admit(WRITE, 1);
    });

    it('release on an empty budget is a no-op', async () => {
      await limiter.release!(ctx(), READ);
      await admit(READ, 60);
      expect(await limiter.check(ctx(), READ, {})).not.toBeNull();
    });

    it('61 concurrent reads for one host: exactly 60 are admitted', async () => {
      const results = await Promise.all(
        Array.from({ length: 61 }, (_, i) =>
          limiter.check(ctx('claude-code', `s${i % 3}`), READ, {})
        )
      );
      expect(results.filter((r) => r === null)).toHaveLength(60);
      expect(results.filter((r) => r?.reason === 'RATE_LIMITED')).toHaveLength(
        1
      );
    });

    it('a refused call takes no unit of the budget', async () => {
      await admit(READ, 60);
      for (let i = 0; i < 5; i += 1) await limiter.check(ctx(), READ, {});
      clock += MINUTE;
      await admit(READ, 60);
    });
  });

  describe('ceilings', () => {
    /** The entity ceiling, so these tests follow its value. */
    const MAX = AGENT_RATE_LIMITS.max_distinct_entities;

    it('entity ceiling: the call that crosses it completes; the next is session_ceiling', async () => {
      const ids = Array.from({ length: MAX - 1 }, (_, i) => uuid(i));
      await admit(READ, 1);
      await recordIds(ids);
      // One distinct id short of the ceiling: still under.
      await admit(READ, 1);
      // Crossing call: two more (one repeat ignored) → MAX + 1.
      await limiter.record!(ctx(), READ, {
        args: {},
        result: contacts([uuid(0), uuid(MAX - 1), uuid(MAX)]),
      });
      const refusal = await limiter.check(ctx(), READ, {});
      expect(refusal?.reason).toBe('session_ceiling');
      expect(readAgentErrorCode(refusal?.result)).toBe('RATE_LIMITED');
      expect(retryAfter(refusal)).toBeGreaterThan(0);
    });

    it('distinct ids are unioned per host across sessions', async () => {
      const first = Array.from({ length: MAX / 2 }, (_, i) => uuid(i));
      const second = Array.from({ length: MAX / 2 }, (_, i) =>
        uuid(i + MAX / 2)
      );
      await recordIds(first, ctx('claude-code', 'a'));
      await recordIds(
        [...first.slice(0, 10), ...second],
        ctx('claude-code', 'b')
      );
      expect(
        (await limiter.check(ctx('claude-code', 'c'), READ, {}))?.reason
      ).toBe('session_ceiling');
      await admit(READ, 1, ctx('codex-cli'));
    });

    it('bytes ceiling: cumulative filtered bytes ≥ 2 MB refuse the next call', async () => {
      const half = 'x'.repeat(AGENT_RATE_LIMITS.max_response_bytes / 2);
      const result = { content: [{ type: 'text' as const, text: half }] };
      await limiter.record!(ctx(), READ, { args: {}, result });
      await admit(READ, 1);
      await limiter.record!(ctx(), READ, { args: {}, result });
      expect((await limiter.check(ctx(), READ, {}))?.reason).toBe(
        'session_ceiling'
      );
    });

    it('counts bytes as UTF-8, not UTF-16 code units', () => {
      expect(responseBytes({ content: [{ type: 'text', text: 'é€😀' }] })).toBe(
        2 + 3 + 4
      );
    });

    it('traversal ceiling: the 51st traversal is refused; a non-traversal read still runs', async () => {
      const relations = getCatalogEntry('get-relations');
      for (let i = 0; i < 50; i += 1) {
        await admit(relations, 1);
        await limiter.record!(ctx(), relations, {
          args: {},
          result: text({ relations: [] }),
        });
        clock += 2_000; // stay under the read budget
      }
      expect((await limiter.check(ctx(), relations, {}))?.reason).toBe(
        'session_ceiling'
      );
      await admit(READ, 1);
    });

    it('include_relations: true makes any call a traversal', async () => {
      expect(isTraversalCall(READ, { include_relations: true })).toBe(true);
      expect(isTraversalCall(READ, { include_relations: false })).toBe(false);
      expect(isTraversalCall(READ, {})).toBe(false);
      limiter = createAgentRateLimiter({
        now: () => clock,
        limits: { max_traversals: 1 },
      });
      await limiter.record!(ctx(), READ, {
        args: { include_relations: true },
        result: text({}),
      });
      expect(
        (await limiter.check(ctx(), READ, { include_relations: true }))?.reason
      ).toBe('session_ceiling');
      await admit(READ, 1);
    });

    it.each([
      'get-relations',
      'find-path',
      'common-connections',
      'get-network',
    ])('%s is a traversal tool', async (name) => {
      limiter = createAgentRateLimiter({
        now: () => clock,
        limits: { max_traversals: 1 },
      });
      const entry = getCatalogEntry(name);
      await limiter.record!(ctx(), entry, { args: {}, result: text({}) });
      expect((await limiter.check(ctx(), entry, {}))?.reason).toBe(
        'session_ceiling'
      );
    });

    it.each(['find-duplicates', 'find-path', 'crm-summary', 'gap-analysis'])(
      'heavy tool %s is refused after the bytes ceiling',
      async (name) => {
        const big = 'y'.repeat(AGENT_RATE_LIMITS.max_response_bytes);
        await limiter.record!(ctx(), READ, {
          args: {},
          result: { content: [{ type: 'text', text: big }] },
        });
        const refusal = await limiter.check(ctx(), getCatalogEntry(name), {});
        expect(refusal?.reason).toBe('session_ceiling');
      }
    );

    it.each(['find-duplicates', 'find-path', 'crm-summary', 'gap-analysis'])(
      'heavy tool %s counts its returned entities and bytes',
      async (name) => {
        limiter = createAgentRateLimiter({
          now: () => clock,
          limits: { max_distinct_entities: 2 },
        });
        const entry = getCatalogEntry(name);
        const payloads: Record<string, unknown> = {
          'find-duplicates': {
            pairs: [{ contacts: [{ id: uuid(1) }, { id: uuid(2) }] }],
          },
          'find-path': {
            paths: [{ entities: [uuid(1), uuid(2)] }],
            ask_first: uuid(1),
          },
          'crm-summary': {
            recent_contacts: [{ id: uuid(1) }, { id: uuid(2) }],
          },
          'gap-analysis': {
            contact_id: uuid(1),
            gaps: [{ entity_id: uuid(2) }],
          },
        };
        await limiter.record!(ctx(), entry, {
          args: {},
          // eslint-disable-next-line security/detect-object-injection -- test table
          result: text(payloads[name]),
        });
        expect((await limiter.check(ctx(), entry, {}))?.reason).toBe(
          'session_ceiling'
        );
      }
    );

    it('a reconnect at the entity ceiling is still refused', async () => {
      const ids = Array.from({ length: MAX }, (_, i) => uuid(i));
      await recordIds(ids, ctx('claude-code', 'old'));
      expect(
        (await limiter.check(ctx('claude-code', 'new'), READ, {}))?.reason
      ).toBe('session_ceiling');
    });

    it('ceiling window: response bytes leave 24 h after they were recorded', async () => {
      await limiter.record!(ctx(), READ, {
        args: {},
        result: {
          content: [
            {
              type: 'text',
              text: 'b'.repeat(AGENT_RATE_LIMITS.max_response_bytes),
            },
          ],
        },
      });
      clock += DAY - 1;
      expect((await limiter.check(ctx(), READ, {}))?.reason).toBe(
        'session_ceiling'
      );
      clock += 1;
      await admit(READ, 1);
    });

    it('ceiling window: traversals leave 24 h after they were recorded', async () => {
      limiter = createAgentRateLimiter({
        now: () => clock,
        limits: { max_traversals: 1 },
      });
      const relations = getCatalogEntry('get-relations');
      await limiter.record!(ctx(), relations, {
        args: {},
        result: text({ relations: [] }),
      });
      clock += DAY - 1;
      expect((await limiter.check(ctx(), relations, {}))?.reason).toBe(
        'session_ceiling'
      );
      clock += 1;
      await admit(relations, 1);
    });

    it('ceiling window: counts leave 24 h after they were recorded', async () => {
      const early = Array.from({ length: MAX - 200 }, (_, i) => uuid(i));
      const late = Array.from({ length: 200 }, (_, i) => uuid(i + MAX - 200));
      await recordIds(early);
      clock += 6 * 60 * MINUTE;
      await recordIds(late);

      const refusal = await limiter.check(ctx(), READ, {});
      expect(refusal?.reason).toBe('session_ceiling');
      // One early id must leave to drop under the ceiling: 18 h from now.
      expect(retryAfter(refusal)).toBe(DAY - 6 * 60 * MINUTE);

      clock += DAY - 6 * 60 * MINUTE - 1;
      expect((await limiter.check(ctx(), READ, {}))?.reason).toBe(
        'session_ceiling'
      );
      clock += 1;
      await admit(READ, 1);
    });

    it('a ceiling retry hint waits for the last ceiling to free', async () => {
      limiter = createAgentRateLimiter({
        now: () => clock,
        limits: { max_distinct_entities: 1, max_response_bytes: 10 },
      });
      await limiter.record!(ctx(), READ, {
        args: {},
        result: contacts([uuid(1)]),
      });
      clock += 1000;
      await limiter.record!(ctx(), READ, {
        args: {},
        result: { content: [{ type: 'text', text: 'z'.repeat(20) }] },
      });
      const refusal = await limiter.check(ctx(), READ, {});
      // Entities free at +24 h, bytes at +24 h + 1 s; now is +1 s.
      expect(retryAfter(refusal)).toBe(DAY);
    });
  });

  describe('store', () => {
    it('a throwing store propagates out of check (the dispatcher fails closed)', async () => {
      limiter = createAgentRateLimiter({
        store: {
          usage: () => {
            throw new Error('store broken');
          },
        },
      });
      await expect(
        (async () => limiter.check(ctx(), READ, {}))()
      ).rejects.toThrow('store broken');
    });

    it('the default clock ignores wall-clock steps', async () => {
      limiter = createAgentRateLimiter();
      const wall = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DAY);
      try {
        await admit(READ, 60);
        // The wall clock steps back a day: counts must still be "now".
        wall.mockReturnValue(Date.now() - 2 * DAY);
        const refusal = await limiter.check(ctx(), READ, {});
        expect(retryAfter(refusal)).toBeLessThanOrEqual(MINUTE);
      } finally {
        wall.mockRestore();
      }
    });

    it('the memory store keeps one entry per host', () => {
      const store = createMemoryRateLimitStore();
      expect(store.usage('claude-code')).toBe(store.usage('claude-code'));
      expect(store.usage('claude-code')).not.toBe(store.usage('codex-cli'));
    });
  });
});

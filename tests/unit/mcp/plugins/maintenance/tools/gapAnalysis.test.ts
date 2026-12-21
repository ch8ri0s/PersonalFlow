import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as z from 'zod/v4';

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

const trace = vi.hoisted(() => ({ events: [] as string[] }));

vi.mock('../../../../../../src/utils/yieldToEventLoop', () => ({
  yieldToEventLoop: () => {
    trace.events.push('yield');
    return Promise.resolve();
  },
}));

import {
  catalogRegistrar,
  withoutEnvelope,
} from '../../contacts/mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';
import type {
  GapRollup,
  GapReviewPage,
  GapSignal,
  GapType,
} from '../../../../../../src/services/kg/IntelligenceService.types';
import { GAP_REVIEW_MAX_PAGE } from '../../../../../../src/shared/gapReviewLimits';
import { RECENCY_HALF_LIFE_DAYS } from '../../../../../../src/services/kg/integrations/recencyConstants';
import { HIDDEN_GAP_TYPES } from '../../../../../../src/services/kg/intelligence/gapPrimitives';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerGapAnalysis = catalogRegistrar('gap-analysis');

// The tool only shapes InsightsService results; every gap decision is mocked
// at the service's method boundary. The real-SQLite proof, suppression and
// What to Fix parity included, is tests/integration/mcp/mcp-gap-analysis.test.ts.

const GAP_TYPES: GapType[] = [
  'missing_email',
  'missing_phone',
  'missing_company_relation',
  'missing_linkedin',
  'stale_interaction',
  'orphan',
  'incomplete_role',
];

function signal(entity_id: string, gap_type: GapType): GapSignal {
  return {
    entity_id,
    gap_type,
    severity: gap_type === 'missing_email' ? 'high' : 'low',
    description: `${gap_type} description`,
    recommended_action: `${gap_type} action`,
    confidence: 1,
    days_since: null,
  };
}

function rollup(): GapRollup {
  const counts = Object.fromEntries(
    GAP_TYPES.map((t) => [t, { total: 2, open: 1 }])
  ) as GapRollup['counts'];
  return { counts, relation_provenance: { inferred: 3, structural: 4 } };
}

function reviewPage(overrides: Partial<GapReviewPage> = {}): GapReviewPage {
  return {
    items: [
      {
        entity_id: 'c-1',
        display_name: 'Ada Lovelace',
        last_interaction_at: '2026-01-01T00:00:00.000Z',
        gaps: [signal('c-1', 'missing_email'), signal('c-1', 'missing_phone')],
      },
    ],
    total_contacts: 1,
    page: 1,
    page_size: 25,
    ...overrides,
  };
}

type ToolResult = { isError?: boolean; content: Array<{ text: string }> };

describe('gap-analysis tool', () => {
  let mock_server: any;
  let tool_config: any;
  let tool_handler: (args: Record<string, unknown>) => Promise<ToolResult>;
  let insights: {
    gapAnalysis: ReturnType<typeof vi.fn>;
    gapRollup: ReturnType<typeof vi.fn>;
    gapReview: ReturnType<typeof vi.fn>;
  };

  const register = (services: Partial<ServiceContainer>) =>
    registerGapAnalysis(mock_server, services as ServiceContainer);

  const ok = async (args: Record<string, unknown>) => {
    const result = await tool_handler(args);
    expect(result.isError, result.content[0]?.text).toBeFalsy();
    return withoutEnvelope(JSON.parse(result.content[0].text));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((_name: string, config: any, handler: any) => {
        tool_config = config;
        tool_handler = handler;
      }),
    };
    insights = {
      gapAnalysis: vi.fn(async (id: string) => ({
        success: true,
        data: [signal(id, 'missing_email'), signal(id, 'missing_linkedin')],
      })),
      gapRollup: vi.fn(async () => ({ success: true, data: rollup() })),
      gapReview: vi.fn(async () => ({ success: true, data: reviewPage() })),
    };
    register({ insightsService: insights as any });
  });

  // Story 89.4: a gap type tied to a hidden source (missing_linkedin while
  // LinkedIn is hidden) is not named, nor is its What to Fix list rule.
  it('registers as gap-analysis and names every visible gap type, no hidden one', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'gap-analysis',
      expect.any(Object),
      expect.any(Function)
    );
    expect(HIDDEN_GAP_TYPES).toEqual(['missing_linkedin']);
    for (const type of GAP_TYPES) {
      if (HIDDEN_GAP_TYPES.includes(type)) {
        expect(tool_config.description).not.toContain(type);
      } else {
        expect(tool_config.description).toContain(type);
      }
    }
    expect(tool_config.description).not.toContain('What to Fix');
    expect(tool_config.description).toContain(
      `no interaction in ${RECENCY_HALF_LIFE_DAYS} days`
    );
  });

  describe('gap_type filter', () => {
    it('passes gap_type to the review and echoes it; counts stay whole', async () => {
      const result = await ok({ gap_type: 'missing_company_relation' });

      expect(insights.gapReview).toHaveBeenCalledWith({
        page: 1,
        page_size: 25,
        gap_type: 'missing_company_relation',
      });
      expect(result).toMatchObject({
        gap_type: 'missing_company_relation',
        counts: rollup().counts,
      });
    });

    it('echoes no gap_type when none was asked for', async () => {
      expect(await ok({})).not.toHaveProperty('gap_type');
    });

    it('with contact_id keeps only that gap type', async () => {
      const result = await ok({ contact_id: 'c-1', gap_type: 'missing_email' });

      expect(result).toEqual({
        gap_type: 'missing_email',
        contact_id: 'c-1',
        gaps: [signal('c-1', 'missing_email')],
      });
    });

    it('accepts every visible gap type and refuses a hidden or unknown one', () => {
      const schema = tool_config.inputSchema as z.ZodType;
      for (const type of GAP_TYPES) {
        expect(schema.safeParse({ gap_type: type }).success).toBe(
          !HIDDEN_GAP_TYPES.includes(type)
        );
      }
      expect(schema.safeParse({ gap_type: 'nope' }).success).toBe(false);
    });
  });

  describe('per contact', () => {
    it('returns the contact gaps in service order, passing no options', async () => {
      const result = await ok({ contact_id: 'c-1' });

      expect(insights.gapAnalysis).toHaveBeenCalledWith('c-1');
      expect(result).toEqual({
        contact_id: 'c-1',
        gaps: [
          signal('c-1', 'missing_email'),
          signal('c-1', 'missing_linkedin'),
        ],
      });
      expect(insights.gapRollup).not.toHaveBeenCalled();
      expect(insights.gapReview).not.toHaveBeenCalled();
    });

    it('returns an empty list for a contact with nothing open', async () => {
      insights.gapAnalysis.mockResolvedValueOnce({ success: true, data: [] });

      expect(await ok({ contact_id: 'c-2' })).toEqual({
        contact_id: 'c-2',
        gaps: [],
      });
    });

    it('reports a failed analysis as an error naming the id, never as no gaps', async () => {
      insights.gapAnalysis.mockResolvedValueOnce({
        success: false,
        error: 'gapAnalysis: entity ghost not found',
      });

      const result = await tool_handler({ contact_id: 'ghost' });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('ghost');
      expect(result.content[0].text).toContain('not found');
    });

    it.each([{ page: 2 }, { page_size: 10 }])(
      'rejects paging %o together with contact_id',
      async (paging) => {
        const result = await tool_handler({ contact_id: 'c-1', ...paging });

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain(
          'page and page_size apply only without contact_id'
        );
        expect(insights.gapAnalysis).not.toHaveBeenCalled();
      }
    );

    it('turns a thrown service error into an error response', async () => {
      insights.gapAnalysis.mockRejectedValueOnce(new Error('db gone'));

      const result = await tool_handler({ contact_id: 'c-1' });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('db gone');
    });
  });

  describe('graph-wide', () => {
    it('runs the rollup, yields, then runs the review page (Story 70.4)', async () => {
      trace.events = [];
      insights.gapRollup.mockImplementationOnce(async () => {
        trace.events.push('rollup start');
        await Promise.resolve();
        trace.events.push('rollup end');
        return { success: true, data: rollup() };
      });
      insights.gapReview.mockImplementationOnce(async () => {
        trace.events.push('review');
        return { success: true, data: reviewPage() };
      });
      await ok({});
      expect(trace.events).toEqual([
        'rollup start',
        'rollup end',
        'yield',
        'review',
      ]);
    });

    it('combines counts and the first review page, without relation_provenance', async () => {
      const result = await ok({});

      expect(insights.gapRollup).toHaveBeenCalledWith();
      expect(insights.gapReview).toHaveBeenCalledWith({
        page: 1,
        page_size: 25,
      });
      expect(insights.gapAnalysis).not.toHaveBeenCalled();
      expect(result).toEqual({
        counts: rollup().counts,
        contacts: [
          {
            entity_id: 'c-1',
            display_name: 'Ada Lovelace',
            last_interaction_at: '2026-01-01T00:00:00.000Z',
            gaps: [
              expect.objectContaining({ gap_type: 'missing_email' }),
              expect.objectContaining({ gap_type: 'missing_phone' }),
            ],
          },
        ],
        total_contacts: 1,
        page: 1,
        page_size: 25,
        has_more: false,
      });
      expect(result).not.toHaveProperty('relation_provenance');
      for (const gap of result.contacts[0].gaps) {
        expect(gap).not.toHaveProperty('entity_id');
      }
    });

    it('passes the requested page and derives has_more from the returned paging', async () => {
      insights.gapReview.mockResolvedValueOnce({
        success: true,
        data: reviewPage({ page: 2, page_size: 10, total_contacts: 21 }),
      });

      const result = await ok({ page: 2, page_size: 10 });

      expect(insights.gapReview).toHaveBeenCalledWith({
        page: 2,
        page_size: 10,
      });
      expect(result).toMatchObject({ page: 2, page_size: 10, has_more: true });
    });

    it('reports a page past the end as an error naming the last page', async () => {
      insights.gapReview.mockResolvedValueOnce({
        success: true,
        data: reviewPage({
          items: [],
          page: 99,
          page_size: 3,
          total_contacts: 4,
        }),
      });

      const result = await tool_handler({ page: 99, page_size: 3 });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('last page is 2');
    });

    it('returns an empty first page for a base with nothing to fix', async () => {
      insights.gapReview.mockResolvedValueOnce({
        success: true,
        data: reviewPage({ items: [], total_contacts: 0 }),
      });

      expect(await ok({})).toMatchObject({
        contacts: [],
        total_contacts: 0,
        has_more: false,
      });
    });

    it('reports no more pages once the last page is reached', async () => {
      insights.gapReview.mockResolvedValueOnce({
        success: true,
        data: reviewPage({ page: 3, page_size: 10, total_contacts: 30 }),
      });

      expect(await ok({ page: 3, page_size: 10 })).toMatchObject({
        has_more: false,
      });
    });

    it.each([
      ['rollup', 'gapRollup', 'gap counts'],
      ['review list', 'gapReview', 'contacts with gaps'],
    ] as const)(
      'fails the call when the %s fails, never partial figures',
      async (_label, method, message) => {
        insights[method].mockResolvedValueOnce({
          success: false,
          error: 'query failed',
        });

        const result = await tool_handler({});

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain(message);
        expect(result.content[0].text).toContain('query failed');
      }
    );

    it('never runs the review pass when the rollup failed (Story 70.4)', async () => {
      insights.gapRollup.mockResolvedValueOnce({
        success: false,
        error: 'query failed',
      });
      const result = await tool_handler({});
      expect(result.isError).toBe(true);
      expect(insights.gapReview).not.toHaveBeenCalled();
    });
  });

  describe('input schema', () => {
    const parse = (args: Record<string, unknown>) =>
      (tool_config.inputSchema as z.ZodType).safeParse(args).success;

    it('accepts no arguments, a contact id, and paging in range', () => {
      expect(parse({})).toBe(true);
      expect(parse({ contact_id: 'c-1' })).toBe(true);
      expect(parse({ page: GAP_REVIEW_MAX_PAGE, page_size: 50 })).toBe(true);
    });

    it.each([
      { page: 0 },
      { page: 1.5 },
      { page: GAP_REVIEW_MAX_PAGE + 1 },
      { page_size: 0 },
      { page_size: 2.5 },
      { page_size: 51 },
    ])('rejects %o', (args) => {
      expect(parse(args)).toBe(false);
    });

    it('offers no staleness, dismissal or focus override', () => {
      const keys = Object.keys((tool_config.inputSchema as any).shape);
      expect(keys.sort()).toEqual([
        'contact_id',
        'gap_type',
        'page',
        'page_size',
      ]);
    });
  });

  it('reports gap analysis as unavailable when the service is missing', async () => {
    register({});

    const result = await tool_handler({ contact_id: 'c-1' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('unavailable');
  });
});

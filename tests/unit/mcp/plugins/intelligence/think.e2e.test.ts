import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { IntelligencePlugin } from '../../../../../src/mcp/plugins/intelligence/intelligence.plugin';
import type { ServiceContainer } from '../../../../../src/mcp/types';

/**
 * MCP-boundary E2E for Story 32.7: exercises the full
 * plugin.initialize() → plugin.register() → registered `think` handler path.
 *
 * The DB/search internals (SearchServiceFacade.hybridSearch) and the Ollama
 * transport are stubbed at their service boundaries — consistent with the rest
 * of the MCP test suite, which mocks the DB boundary (global better-sqlite3
 * mock) rather than booting the full real stack.
 */
describe('intelligence plugin — think E2E (plugin → tool → handler)', () => {
  let server: any;
  let handlers: Record<string, any>;
  const hybridSearch = vi.fn();
  const isAvailable = vi.fn().mockResolvedValue(true);
  const synthesize = vi.fn();

  const buildContainer = (): ServiceContainer =>
    ({
      searchService: { hybridSearch },
      synthesisProvider: { isAvailable, synthesize },
    }) as unknown as ServiceContainer;

  beforeEach(() => {
    vi.clearAllMocks();
    handlers = {};
    server = {
      registerTool: vi.fn((name: string, _config: any, handler: any) => {
        handlers[name] = handler;
      }),
      registerPrompt: vi.fn(),
    };
  });

  it('answers a question with citations through the registered tool', async () => {
    hybridSearch.mockResolvedValue({
      success: true,
      data: [
        {
          entity: {
            id: 'p-1',
            name: 'Sophie Martin',
            type: 'Contact',
            properties: { company: 'Sequoia', job_title: 'Partner' },
          },
          score: 0.92,
          highlights: ['Partner at <b>Sequoia</b>'],
        },
      ],
    });
    synthesize.mockResolvedValue('You know Sophie Martin, a Partner at Sequoia.');

    const plugin = new IntelligencePlugin();
    await plugin.initialize(buildContainer());
    plugin.register(server);

    expect(handlers.think).toBeTypeOf('function');

    const result = await handlers.think({ question: 'who do I know at Sequoia?' });
    const payload = JSON.parse(result.content[0].text);

    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(payload.answer).toContain('Sophie Martin');
    expect(payload.citations).toEqual([
      { entity_id: 'p-1', name: 'Sophie Martin', snippet: 'Partner at Sequoia' },
    ]);
  });

  it('returns an honest gap (no synthesis) when the graph has no match', async () => {
    hybridSearch.mockResolvedValue({ success: true, data: [] });

    const plugin = new IntelligencePlugin();
    await plugin.initialize(buildContainer());
    plugin.register(server);

    const result = await handlers.think({ question: 'who do I know at Atlantis Corp?' });
    const payload = JSON.parse(result.content[0].text);

    expect(synthesize).not.toHaveBeenCalled();
    expect(payload.citations).toEqual([]);
    expect(payload.answer).toContain('Atlantis Corp');
    expect(result.isError).toBeUndefined();
  });
});

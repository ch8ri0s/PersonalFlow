import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerThink } from '../../../../../../src/mcp/plugins/intelligence/tools/think';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

describe('think tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;
  let tool_config: any;

  const hybridSearch = vi.fn();
  const isAvailable = vi.fn();
  const synthesize = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, config: any, handler: any) => {
        tool_config = config;
        tool_handler = handler;
      }),
    };

    mock_services = {
      searchService: { hybridSearch } as any,
      synthesisProvider: { isAvailable, synthesize } as any,
    };

    registerThink(mock_server, mock_services as ServiceContainer);
  });

  const seedResults = (results: any[]) =>
    hybridSearch.mockResolvedValue({ success: true, data: results });

  it('registers a tool named "think" with an input schema', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'think',
      expect.objectContaining({ title: 'Think' }),
      expect.any(Function)
    );
    expect(tool_config.inputSchema).toBeDefined();
  });

  it('synthesizes a cited answer from retrieved sources (snake_case payload)', async () => {
    seedResults([
      {
        entity: {
          id: 'c-1',
          name: 'Marie Dupont',
          type: 'Contact',
          properties: { company: 'Acme', job_title: 'CTO' },
        },
        score: 0.9,
        highlights: ['<b>Acme</b> CTO'],
      },
      {
        entity: {
          id: 'c-2',
          name: 'Jean Bernard',
          type: 'Contact',
          properties: { company: 'Acme' },
        },
        score: 0.7,
      },
    ]);
    isAvailable.mockResolvedValue(true);
    synthesize.mockResolvedValue('Marie Dupont (CTO) and Jean Bernard are at Acme.');

    const result = await tool_handler({ question: 'who do I know at Acme?' });

    expect(hybridSearch).toHaveBeenCalledWith({
      query: 'who do I know at Acme?',
      top_k: 8,
    });
    expect(synthesize).toHaveBeenCalledTimes(1);

    const payload = JSON.parse(result.content[0].text);
    expect(payload.answer).toContain('Acme');
    expect(payload.citations).toHaveLength(2);
    // highlight-sourced snippet, markup stripped
    expect(payload.citations[0]).toEqual({
      entity_id: 'c-1',
      name: 'Marie Dupont',
      snippet: 'Acme CTO',
    });
    // fallback snippet derived from entity properties when no highlight
    expect(payload.citations[1].snippet).toBe('Acme');
    expect(result.isError).toBeUndefined();
  });

  it('returns an honest gap WITHOUT calling the LLM when retrieval is empty', async () => {
    seedResults([]);

    const result = await tool_handler({ question: 'who do I know at Sequoia?' });

    expect(isAvailable).not.toHaveBeenCalled();
    expect(synthesize).not.toHaveBeenCalled();
    const payload = JSON.parse(result.content[0].text);
    expect(payload.citations).toEqual([]);
    expect(payload.answer).toContain('Sequoia');
    expect(result.isError).toBeUndefined();
  });

  it('returns a structured error when Ollama is unreachable (no synthesis)', async () => {
    seedResults([
      { entity: { id: 'c-1', name: 'X', type: 'Contact', properties: {} }, score: 0.5 },
    ]);
    isAvailable.mockResolvedValue(false);

    const result = await tool_handler({ question: 'anything?' });

    expect(synthesize).not.toHaveBeenCalled();
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Ollama/i);
  });

  it('returns a structured error when no synthesis provider is wired', async () => {
    registerThink(mock_server, {
      searchService: { hybridSearch },
    } as unknown as ServiceContainer);
    const handler = mock_server.registerTool.mock.calls.at(-1)[2];

    const result = await handler({ question: 'anything?' });

    expect(result.isError).toBe(true);
    expect(hybridSearch).not.toHaveBeenCalled();
  });

  it('treats a failed search as an honest gap (no synthesis)', async () => {
    hybridSearch.mockResolvedValue({ success: false, error: 'boom' });

    const result = await tool_handler({ question: 'q?' });

    const payload = JSON.parse(result.content[0].text);
    expect(payload.citations).toEqual([]);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('respects max_sources for retrieval', async () => {
    seedResults([
      { entity: { id: 'a', name: 'A', type: 'Contact', properties: {} }, score: 0.9 },
    ]);
    isAvailable.mockResolvedValue(true);
    synthesize.mockResolvedValue('ans');

    await tool_handler({ question: 'q', max_sources: 3 });

    expect(hybridSearch).toHaveBeenCalledWith({ query: 'q', top_k: 3 });
  });

  it('returns a structured error (no crash) when retrieval throws', async () => {
    hybridSearch.mockRejectedValue(new Error('db locked'));

    const result = await tool_handler({ question: 'q' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/db locked/);
  });
});

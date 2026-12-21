import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { catalogRegistrar } from '../../contacts/mcpToolTestHelpers';
import type { ServiceContainer } from '../../../../../../src/mcp/types';
import type { DuplicateSuggestion } from '../../../../../../src/types/duplicate';

/** Registers this one tool through the real catalog path (Story 69.3). */
const registerFindDuplicates = catalogRegistrar('find-duplicates');

// The tool used to call `scanForDuplicates` / `findDuplicatesForEntity`,
// which do not exist, and this test mocked exactly those — so every real call
// failed while CI stayed green. The real-SQLite proof is
// tests/integration/mcp/mcp-read-tools.test.ts; this file pins the contract
// with DuplicateDetectionService.runFullScan.

function suggestion(
  contact1_id: string,
  contact2_id: string,
  confidence: number
): DuplicateSuggestion {
  return {
    id: `${contact1_id}:${contact2_id}`,
    contact1_id,
    contact2_id,
    confidence,
    match_reasons: [
      { type: 'email_exact', field: 'email', similarity: 1 },
      { type: 'name_fuzzy', similarity: 0.9 },
    ],
    status: 'pending',
    created_at: '2026-10-05',
    updated_at: '2026-10-05',
  };
}

function scanResult(suggestions: DuplicateSuggestion[]) {
  return {
    success: true,
    data: {
      scan_id: 's',
      started_at: '',
      completed_at: '',
      total_entities: 4,
      duplicates_found: suggestions.length,
      suggestions,
      elapsed_ms: 1,
    },
  };
}

const PEOPLE: Record<string, { first_name: string; last_name: string }> = {
  'c-1': { first_name: 'Ada', last_name: 'Lovelace' },
  'c-2': { first_name: 'Ada', last_name: 'Lovelace' },
  'c-3': { first_name: 'Grace', last_name: 'Hopper' },
  'c-4': { first_name: 'Grace', last_name: 'B. Hopper' },
};

describe('find-duplicates tool', () => {
  let mock_server: any;
  let runFullScan: ReturnType<typeof vi.fn>;
  let getEntity: ReturnType<typeof vi.fn>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };
    runFullScan = vi.fn();
    getEntity = vi.fn(async (id: string) =>
      // eslint-disable-next-line security/detect-object-injection
      PEOPLE[id]
        ? // eslint-disable-next-line security/detect-object-injection
          {
            success: true,
            data: { id, type: 'Contact', properties: PEOPLE[id] },
          }
        : { success: true, data: null }
    );

    registerFindDuplicates(mock_server, {
      duplicateDetectionService: { runFullScan },
      entityService: { getEntity },
    } as unknown as ServiceContainer);
  });

  const parse = (result: any) => JSON.parse(result.content[0].text);

  it('registers tool with name "find-duplicates"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'find-duplicates',
      expect.objectContaining({ title: 'Find Duplicates' }),
      expect.any(Function)
    );
  });

  it('scans without persisting and defers the threshold to the app default', async () => {
    runFullScan.mockResolvedValue(scanResult([]));

    await tool_handler({});

    expect(runFullScan).toHaveBeenCalledWith({
      similarity_threshold: undefined,
      persist: false,
    });
  });

  it('passes an explicit threshold through', async () => {
    runFullScan.mockResolvedValue(scanResult([]));

    await tool_handler({ threshold: 0.8 });

    expect(runFullScan).toHaveBeenCalledWith({
      similarity_threshold: 0.8,
      persist: false,
    });
  });

  it('returns pairs with resolved contacts, highest confidence first', async () => {
    runFullScan.mockResolvedValue(
      scanResult([
        suggestion('c-3', 'c-4', 0.7),
        suggestion('c-1', 'c-2', 0.95),
      ])
    );

    const data = parse(await tool_handler({}));

    expect(data.total_pairs).toBe(2);
    expect(data.truncated).toBe(false);
    expect(data.pairs.map((p: any) => p.confidence)).toEqual([0.95, 0.7]);
    expect(data.pairs[0].contacts).toEqual([
      expect.objectContaining({ id: 'c-1', first_name: 'Ada' }),
      expect.objectContaining({ id: 'c-2', last_name: 'Lovelace' }),
    ]);
    // Field name when the reason has one, else the reason type.
    expect(data.pairs[0].match_reasons).toEqual(['email', 'name_fuzzy']);
    // Each contact is looked up once.
    expect(getEntity).toHaveBeenCalledTimes(4);
  });

  it('keeps only pairs involving contact_id when given', async () => {
    runFullScan.mockResolvedValue(
      scanResult([suggestion('c-1', 'c-2', 0.9), suggestion('c-3', 'c-4', 0.9)])
    );

    const asFirst = parse(await tool_handler({ contact_id: 'c-1' }));
    const asSecond = parse(await tool_handler({ contact_id: 'c-4' }));

    expect(asFirst.total_pairs).toBe(1);
    expect(asFirst.pairs[0].contacts[0].id).toBe('c-1');
    expect(asSecond.total_pairs).toBe(1);
    expect(asSecond.pairs[0].contacts[1].id).toBe('c-4');
  });

  it('errors on an unknown contact_id before scanning', async () => {
    const result = await tool_handler({ contact_id: 'missing' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      'No PersonalFLOW record with id `missing` was found.'
    );
    expect(runFullScan).not.toHaveBeenCalled();
  });

  it('errors when the contact lookup fails', async () => {
    getEntity.mockResolvedValueOnce({ success: false, error: 'db gone' });

    const result = await tool_handler({ contact_id: 'c-1' });

    expect(result.isError).toBe(true);
    expect(runFullScan).not.toHaveBeenCalled();
  });

  it('caps the pairs at 50 and reports the full total', async () => {
    const many = Array.from({ length: 51 }, (_, i) =>
      suggestion('c-1', 'c-2', 1 - i / 100)
    );
    runFullScan.mockResolvedValue(scanResult(many));

    const data = parse(await tool_handler({}));

    expect(data.pairs).toHaveLength(50);
    expect(data.total_pairs).toBe(51);
    expect(data.truncated).toBe(true);
  });

  it('falls back to the bare id when a paired contact no longer resolves', async () => {
    runFullScan.mockResolvedValue(scanResult([suggestion('c-1', 'gone', 0.9)]));

    const data = parse(await tool_handler({}));

    expect(data.pairs[0].contacts[1]).toEqual({ id: 'gone' });
  });

  it('returns error on scan failure', async () => {
    runFullScan.mockResolvedValue({ success: false, error: 'Index corrupted' });

    const result = await tool_handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Index corrupted');
  });

  it('returns error on exception', async () => {
    runFullScan.mockRejectedValue(new Error('OOM'));

    const result = await tool_handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('OOM');
  });
});

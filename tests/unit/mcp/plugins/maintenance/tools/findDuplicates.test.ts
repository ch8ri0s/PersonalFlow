import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerFindDuplicates } from '../../../../../../src/mcp/plugins/maintenance/tools/findDuplicates';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

describe('find-duplicates tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerTool: vi.fn((_name: string, _config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_services = {
      duplicateDetectionService: {
        findDuplicatesForEntity: vi.fn(),
        scanForDuplicates: vi.fn(),
      } as any,
    };

    registerFindDuplicates(mock_server, mock_services as ServiceContainer);
  });

  it('registers tool with name "find-duplicates"', () => {
    expect(mock_server.registerTool).toHaveBeenCalledWith(
      'find-duplicates',
      expect.objectContaining({
        title: 'Find Duplicates',
      }),
      expect.any(Function)
    );
  });

  it('runs global scan when no contact_id provided', async () => {
    (
      mock_services.duplicateDetectionService as any
    ).scanForDuplicates.mockResolvedValue({
      success: true,
      data: [
        {
          entities: [
            {
              id: 'c-1',
              properties: { first_name: 'Alice', last_name: 'A' },
              score: 0.9,
            },
            {
              id: 'c-2',
              properties: { first_name: 'Alicia', last_name: 'A' },
              score: 0.9,
            },
          ],
        },
      ],
    });

    const result = await tool_handler({});

    expect(
      (mock_services.duplicateDetectionService as any).scanForDuplicates
    ).toHaveBeenCalledWith({ threshold: 0.7 });
    const data = JSON.parse(result.content[0].text);
    expect(data.total_groups).toBe(1);
    expect(data.groups[0].contacts).toHaveLength(2);
  });

  it('runs per-contact scan when contact_id provided', async () => {
    (
      mock_services.duplicateDetectionService as any
    ).findDuplicatesForEntity.mockResolvedValue({
      success: true,
      data: [],
    });

    const result = await tool_handler({ contact_id: 'c-1', threshold: 0.8 });

    expect(
      (mock_services.duplicateDetectionService as any).findDuplicatesForEntity
    ).toHaveBeenCalledWith('c-1', { threshold: 0.8 });
    const data = JSON.parse(result.content[0].text);
    expect(data.total_groups).toBe(0);
  });

  it('returns error on scan failure', async () => {
    (
      mock_services.duplicateDetectionService as any
    ).scanForDuplicates.mockResolvedValue({
      success: false,
      error: 'Index corrupted',
    });

    const result = await tool_handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Index corrupted');
  });

  it('returns error on exception', async () => {
    (
      mock_services.duplicateDetectionService as any
    ).scanForDuplicates.mockRejectedValue(new Error('OOM'));

    const result = await tool_handler({});

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('OOM');
  });

  it('uses default threshold 0.7', async () => {
    (
      mock_services.duplicateDetectionService as any
    ).scanForDuplicates.mockResolvedValue({
      success: true,
      data: [],
    });

    await tool_handler({});

    expect(
      (mock_services.duplicateDetectionService as any).scanForDuplicates
    ).toHaveBeenCalledWith({ threshold: 0.7 });
  });
});

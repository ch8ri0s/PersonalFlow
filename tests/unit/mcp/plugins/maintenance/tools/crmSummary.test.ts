import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});
vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerCrmSummary } from '../../../../../../src/mcp/plugins/maintenance/tools/crmSummary';
import type { ServiceContainer } from '../../../../../../src/mcp/types';

describe('crm-summary tool', () => {
  let mock_server: any;
  let mock_services: Partial<ServiceContainer>;
  let tool_handler: any;

  const mock_prepare = vi.fn();
  const mock_get = vi.fn();
  const mock_all = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mock_server = {
      registerTool: vi.fn((name: string, config: any, handler: any) => {
        tool_handler = handler;
      }),
    };

    mock_prepare.mockReturnValue({ get: mock_get, all: mock_all });
    mock_get.mockReturnValue({ count: 0 });
    mock_all.mockReturnValue([]);

    mock_services = {
      entityService: {
        queryEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { total: 0, entities: [] },
        }),
      } as any,
      db: {
        db: { prepare: mock_prepare },
      } as any,
    };
    registerCrmSummary(mock_server, mock_services as ServiceContainer);
  });

  it('returns complete CRM summary', async () => {
    (mock_services.entityService as any).queryEntities
      .mockResolvedValueOnce({ success: true, data: { total: 42 } }) // contacts
      .mockResolvedValueOnce({ success: true, data: { total: 8 } }) // companies
      .mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'c-1',
              properties: { first_name: 'Alice' },
              created_at: '2026-03-20',
            },
          ],
        },
      }); // recent

    mock_get
      .mockReturnValueOnce({ count: 100 }) // relationships
      .mockReturnValueOnce({ count: 5 }) // orphans
      .mockReturnValueOnce({ count: 12 }); // missing info

    mock_all.mockReturnValue([
      { tag: 'vip', count: 15 },
      { tag: 'tech', count: 10 },
    ]);

    const result = await tool_handler({});
    const data = JSON.parse(result.content[0].text);

    expect(data.total_contacts).toBe(42);
    expect(data.total_companies).toBe(8);
    expect(data.total_relationships).toBe(100);
    expect(data.recent_contacts).toHaveLength(1);
    expect(data.orphan_contacts).toBe(5);
    expect(data.contacts_missing_info).toBe(12);
    expect(data.top_tags).toEqual([
      { tag: 'vip', count: 15 },
      { tag: 'tech', count: 10 },
    ]);
  });

  it('handles query failure gracefully', async () => {
    (mock_services.entityService as any).queryEntities.mockRejectedValue(
      new Error('DB offline')
    );

    const result = await tool_handler({});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('DB offline');
  });
});

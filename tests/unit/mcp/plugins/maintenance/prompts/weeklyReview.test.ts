import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerWeeklyReview } from '../../../../../../src/mcp/plugins/maintenance/prompts/weeklyReview';

describe('weekly-review prompt', () => {
  let mock_server: any;
  let prompt_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerPrompt: vi.fn((_name: string, _config: any, handler: any) => {
        prompt_handler = handler;
      }),
    };

    registerWeeklyReview(mock_server);
  });

  it('registers prompt with name "weekly-review"', () => {
    expect(mock_server.registerPrompt).toHaveBeenCalledWith(
      'weekly-review',
      expect.objectContaining({
        title: 'Weekly Review',
        description: expect.stringContaining('Review your PersonalFLOW'),
      }),
      expect.any(Function)
    );
  });

  it('returns messages with CRM review instructions', async () => {
    const result = await prompt_handler();

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = result.messages[0].content.text;
    expect(text).toContain('crm-summary');
    expect(text).toContain('find-duplicates');
  });

  // Story 32.8: one definition of missing data, gap-analysis's.
  it('draws gaps from gap-analysis and states no definition of its own', async () => {
    const result = await prompt_handler();
    const text: string = result.messages[0].content.text;

    expect(text).toContain('gap-analysis');
    expect(text).toContain('prioritized list of contacts with gaps');
    expect(text).not.toMatch(/no tags/i);
    expect(text).not.toMatch(/no email, no company/i);
    expect(text).not.toMatch(/missing key info/i);
    expect(text).not.toMatch(/orphan/i);
    expect(text).not.toMatch(/no notes/i);
  });

  it('takes no arguments', async () => {
    const result = await prompt_handler();
    expect(result.messages).toBeDefined();
  });
});

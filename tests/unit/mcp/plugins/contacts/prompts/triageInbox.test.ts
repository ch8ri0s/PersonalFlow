import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerTriageInbox } from '../../../../../../src/mcp/plugins/contacts/prompts/triageInbox';

describe('triage-inbox prompt', () => {
  let mock_server: any;
  let prompt_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerPrompt: vi.fn((_name: string, _config: any, handler: any) => {
        prompt_handler = handler;
      }),
    };

    registerTriageInbox(mock_server);
  });

  it('registers prompt with name "triage-inbox"', () => {
    expect(mock_server.registerPrompt).toHaveBeenCalledWith(
      'triage-inbox',
      expect.objectContaining({
        title: 'Triage Inbox',
        description: expect.stringContaining('email tool'),
      }),
      expect.any(Function)
    );
  });

  it('defaults the window to the last 7 days and omits focus', async () => {
    const result = await prompt_handler({});

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = result.messages[0].content.text;
    expect(text).toContain('the last 7 days');
    expect(text).not.toContain('Focus on:');
  });

  it('uses the given period and focus', async () => {
    const result = await prompt_handler({
      period: 'this week',
      focus: 'the Geneva tender',
    });

    const text = result.messages[0].content.text;
    expect(text).toContain('email from this week');
    expect(text).toContain('Focus on: the Geneva tender');
  });

  it('routes known contacts to record-interaction and unknown people to propose-contact, never add-contact', async () => {
    const text = (await prompt_handler({})).messages[0].content.text;

    expect(text).toContain('find-contacts');
    expect(text).toContain('record-interaction');
    expect(text).toContain('propose-contact');
    expect(text).toContain('Do NOT call add-contact');
    expect(text).toContain('source "gmail"');
    expect(text).toContain('source_ref');
  });

  it('keeps the agent header-only and explains write refusals', async () => {
    const text = (await prompt_handler({})).messages[0].content.text;

    expect(text).toContain('headers only');
    expect(text).toContain('Do not open bodies');
    expect(text).toContain('PersonalFLOW is open');
  });
});

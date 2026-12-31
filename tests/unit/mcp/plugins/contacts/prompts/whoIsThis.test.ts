import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerWhoIsThis } from '../../../../../../src/mcp/plugins/contacts/prompts/whoIsThis';

describe('who-is-this prompt', () => {
  let mock_server: any;
  let prompt_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerPrompt: vi.fn((_name: string, _config: any, handler: any) => {
        prompt_handler = handler;
      }),
    };

    registerWhoIsThis(mock_server);
  });

  it('registers prompt with name "who-is-this"', () => {
    expect(mock_server.registerPrompt).toHaveBeenCalledWith(
      'who-is-this',
      expect.objectContaining({
        title: 'Who Is This?',
        description: expect.stringContaining('everything you know'),
      }),
      expect.any(Function)
    );
  });

  it('returns messages with person name', async () => {
    const result = await prompt_handler({ person_name: 'Marie Dupont' });

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = result.messages[0].content.text;
    expect(text).toContain('Marie Dupont');
  });

  it('includes tool usage instructions', async () => {
    const result = await prompt_handler({ person_name: 'John' });

    const text = result.messages[0].content.text;
    expect(text).toContain('find-contacts');
    expect(text).toContain('get-contact');
    expect(text).toContain('get-network');
    // Story 95.6: "who connects us" is the intro-path finder.
    expect(text).toContain('Find who connects us using find-path');
  });
});

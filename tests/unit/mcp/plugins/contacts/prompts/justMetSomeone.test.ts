import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('zod/v4', async () => {
  const actual = await vi.importActual('zod');
  return { ...actual, default: actual };
});

vi.mock('@modelcontextprotocol/sdk/server/mcp.js', () => ({
  McpServer: vi.fn(),
}));

import { registerJustMetSomeone } from '../../../../../../src/mcp/plugins/contacts/prompts/justMetSomeone';

describe('just-met-someone prompt', () => {
  let mock_server: any;
  let prompt_handler: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mock_server = {
      registerPrompt: vi.fn((_name: string, _config: any, handler: any) => {
        prompt_handler = handler;
      }),
    };

    registerJustMetSomeone(mock_server);
  });

  it('registers prompt with name "just-met-someone"', () => {
    expect(mock_server.registerPrompt).toHaveBeenCalledWith(
      'just-met-someone',
      expect.objectContaining({
        title: 'Just Met Someone',
        description: expect.stringContaining('Record a new contact'),
      }),
      expect.any(Function)
    );
  });

  it('returns messages with person name and context', async () => {
    const result = await prompt_handler({
      person_name: 'Alice Martin',
      context: 'Tech conference in Paris',
    });

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = result.messages[0].content.text;
    expect(text).toContain('Alice Martin');
    expect(text).toContain('Tech conference in Paris');
  });

  it('includes details when provided', async () => {
    const result = await prompt_handler({
      person_name: 'Bob',
      context: 'Dinner party',
      details: 'Works at Google, knows Sarah',
    });

    const text = result.messages[0].content.text;
    expect(text).toContain('Works at Google, knows Sarah');
  });

  it('works without optional details', async () => {
    const result = await prompt_handler({
      person_name: 'Carol',
      context: 'LinkedIn message',
    });

    const text = result.messages[0].content.text;
    expect(text).toContain('Carol');
    expect(text).not.toContain("Here's what I remember");
  });

  it('includes tool usage instructions', async () => {
    const result = await prompt_handler({
      person_name: 'Dave',
      context: 'Meeting',
    });

    const text = result.messages[0].content.text;
    expect(text).toContain('find-contacts');
    expect(text).toContain('add-contact');
    expect(text).toContain('get-contact');
    // An existing contact is not edited: the assistant drafts the note for
    // the user to add, and proposes each shared-connection link (Story 95.7),
    // which waits for the user's approval.
    expect(text).not.toContain('add-note');
    expect(text).toContain('you cannot edit an existing contact');
    expect(text).toContain('I will add it in PersonalFLOW');
    expect(text).toContain('propose each link with link-contacts');
    expect(text).toContain('waiting for my approval');
    expect(text).not.toContain('I will apply them');
  });
});

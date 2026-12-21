import { describe, it, expect, beforeEach } from 'vitest';

import { registerTriageInbox } from '../../../../../../src/mcp/plugins/contacts/prompts/triageInbox';
import { capturePrompt, promptText } from '../mcpToolTestHelpers';

describe('triage-inbox prompt', () => {
  let handler: (args: any) => Promise<any>;

  beforeEach(() => {
    handler = capturePrompt(registerTriageInbox).handler;
  });

  it('registers prompt with name "triage-inbox"', () => {
    const { server } = capturePrompt(registerTriageInbox);
    expect(server.registerPrompt).toHaveBeenCalledWith(
      'triage-inbox',
      expect.objectContaining({
        title: 'Triage Inbox',
        description: expect.stringContaining('email tool'),
      }),
      expect.any(Function)
    );
  });

  it('defaults the window to the last 7 days and omits focus', async () => {
    const { messages } = await handler({});
    expect(messages).toEqual([
      expect.objectContaining({
        role: 'user',
        content: expect.objectContaining({ type: 'text' }),
      }),
    ]);

    const text = messages[0].content.text;
    expect(text).toContain('the last 7 days');
    expect(text).not.toContain('Focus on:');
  });

  it('uses the given period and focus', async () => {
    const text = await promptText(handler, {
      period: 'this week',
      focus: 'the Geneva tender',
    });
    expect(text).toContain('email from this week');
    expect(text).toContain('Focus on: the Geneva tender');
  });

  it('writes nothing for known contacts, routes unknown people to propose-contact, never add-contact', async () => {
    const text = await promptText(handler);
    for (const tool of ['find-contacts', 'propose-contact', 'propose-batch']) {
      expect(text).toContain(tool);
    }
    // Assistants are not given record-interaction: known contacts go in the
    // summary instead.
    expect(text).not.toContain('record-interaction');
    expect(text).toContain('If they are a known contact: write nothing');
    expect(text).toContain('Do NOT call add-contact');
    // Story 89.4: no hidden source.
    expect(text).not.toMatch(/gmail/i);
  });

  it('keeps the agent header-only and explains write refusals', async () => {
    const text = await promptText(handler);
    expect(text).toContain('headers only');
    expect(text).toContain('Do not open bodies');
    for (const code of ['TOOL_OFF', 'NOT_AVAILABLE_TO_HOSTS', 'MCP_DISABLED']) {
      expect(text).toContain(code);
    }
  });

  // Story 77.1: proposals say where the data came from, and stop at the cap.
  it('asks for origin host_connector and stops proposing at pending_cap', async () => {
    const text = await promptText(handler);
    expect(text).toContain('origin "host_connector"');
    expect(text).toContain('"pending_cap"');
    expect(text).toContain('Suggestions Inbox');
  });
});

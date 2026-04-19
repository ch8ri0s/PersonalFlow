// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { extractAssistantReply } from '../../../../../src/services/ai/helpers/TransformersHelpers';

describe('extractAssistantReply', () => {
  it('returns empty string for undefined input', () => {
    expect(extractAssistantReply(undefined)).toBe('');
  });

  it('returns empty string for null input', () => {
    expect(extractAssistantReply(null)).toBe('');
  });

  it('returns empty string for empty array', () => {
    expect(extractAssistantReply([])).toBe('');
  });

  it('returns empty string when first element has no generated_text', () => {
    expect(extractAssistantReply([{}])).toBe('');
  });

  it('returns plain string generated_text (legacy non-chat pipeline shape)', () => {
    expect(extractAssistantReply([{ generated_text: 'hello world' }])).toBe(
      'hello world'
    );
  });

  it('extracts the last assistant message from chat-format array', () => {
    const output = [
      {
        generated_text: [
          { role: 'user', content: 'prompt' },
          { role: 'assistant', content: 'reply' },
        ],
      },
    ];
    expect(extractAssistantReply(output)).toBe('reply');
  });

  it('prefers the last assistant message when multiple are present', () => {
    const output = [
      {
        generated_text: [
          { role: 'user', content: 'q1' },
          { role: 'assistant', content: 'first' },
          { role: 'user', content: 'q2' },
          { role: 'assistant', content: 'second' },
        ],
      },
    ];
    expect(extractAssistantReply(output)).toBe('second');
  });

  it('falls back to the last message of any role when no assistant present', () => {
    // Defensive: if the pipeline echoes only user turns, return the tail
    // rather than silently dropping the output.
    const output = [
      {
        generated_text: [
          { role: 'user', content: 'only user' },
          { role: 'system', content: 'tail' },
        ],
      },
    ];
    expect(extractAssistantReply(output)).toBe('tail');
  });

  it('returns empty string for empty chat-format array', () => {
    expect(extractAssistantReply([{ generated_text: [] }])).toBe('');
  });

  it('handles single-message object form { role, content }', () => {
    const output = [
      { generated_text: { role: 'assistant', content: 'single' } },
    ];
    expect(extractAssistantReply(output)).toBe('single');
  });

  it('never returns "[object Object]" when content is non-string', () => {
    const output = [
      { generated_text: { role: 'assistant', content: { nested: true } } },
    ];
    expect(extractAssistantReply(output)).toBe('');
  });

  it('returns empty string when chat message content is missing', () => {
    const output = [{ generated_text: [{ role: 'assistant' }] }];
    expect(extractAssistantReply(output)).toBe('');
  });

  it('returns empty string for non-array, non-string, non-object generated_text', () => {
    expect(extractAssistantReply([{ generated_text: 42 as unknown }])).toBe('');
  });
});

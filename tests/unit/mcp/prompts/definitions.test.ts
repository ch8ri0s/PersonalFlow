// SPDX-License-Identifier: EUPL-1.2
/**
 * The prompt definitions the headless plugins, the stdio proxy and the skill
 * share: argument checks, and a guard that no prompt tells an assistant to
 * call a tool it is not given.
 */
import { describe, it, expect } from 'vitest';
import {
  checkPromptArguments,
  findPromptDefinition,
  PROMPT_DEFINITIONS,
  promptMessages,
  type PromptDefinition,
} from '../../../../src/mcp/prompts/definitions';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog';
import { servedEntries } from '../../../../src/mcp/catalog/served';
import { START_PERSONALFLOW_TOOL_NAME } from '../../../../src/mcp/proxy/startPersonalflow';

/** Every argument filled, so each optional branch of the text renders. */
function renderedWithAll(prompt: PromptDefinition): string {
  const args = Object.fromEntries(
    prompt.arguments.map((a) => [a.name, `value of ${a.name}`])
  );
  return prompt.render(args);
}

describe('prompt definitions', () => {
  it('have unique names', () => {
    const names = PROMPT_DEFINITIONS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(PROMPT_DEFINITIONS.map((p) => [p.name, p] as const))(
    '%s names only tools an assistant is given',
    (_name, prompt) => {
      const served = new Set([
        ...servedEntries('full').map((e) => e.name),
        START_PERSONALFLOW_TOOL_NAME,
      ]);
      const text = `${prompt.description}\n${renderedWithAll(prompt)}`;
      const named = AGENT_CATALOG.map((e) => e.name).filter((name) =>
        new RegExp(`(^|[^a-z-])${name}([^a-z-]|$)`).test(text)
      );
      expect(named.filter((name) => !served.has(name))).toEqual([]);
    }
  );

  it('finds a prompt by name, and null for an unknown one', () => {
    expect(findPromptDefinition('weekly-review')?.title).toBe('Weekly Review');
    expect(findPromptDefinition('nope')).toBeNull();
  });

  describe('checkPromptArguments', () => {
    const prompt = findPromptDefinition('just-met-someone')!;

    it('keeps the string arguments and drops unknown ones', () => {
      expect(
        checkPromptArguments(prompt, {
          person_name: 'Ada',
          context: 'a talk',
          extra: 'x',
        })
      ).toEqual({ ok: true, args: { person_name: 'Ada', context: 'a talk' } });
    });

    it.each([
      [{ person_name: 'Ada' }, 'needs the argument context'],
      [{ person_name: 'Ada', context: '' }, 'needs the argument context'],
      [undefined, 'needs the argument person_name'],
      [{ person_name: 1, context: 'x' }, 'must be a string'],
    ])('refuses %o', (raw, message) => {
      const checked = checkPromptArguments(prompt, raw);
      expect(checked.ok).toBe(false);
      expect(!checked.ok && checked.message).toContain(message);
    });

    it('accepts no arguments for a prompt that takes none', () => {
      const weekly = findPromptDefinition('weekly-review')!;
      expect(checkPromptArguments(weekly, undefined)).toEqual({
        ok: true,
        args: {},
      });
    });
  });

  it('renders one user message with the prompt text', () => {
    const prompt = findPromptDefinition('who-is-this')!;
    const result = promptMessages(prompt, { person_name: 'Grace' });
    expect(result.messages).toEqual([
      {
        role: 'user',
        content: {
          type: 'text',
          text: expect.stringContaining('who Grace is'),
        },
      },
    ]);
  });
});

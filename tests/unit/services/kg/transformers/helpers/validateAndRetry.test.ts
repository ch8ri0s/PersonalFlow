// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.3 (AC1/AC3): generic single-retry validate helper.
 *
 * Control-flow transplant of the repo's one self-correcting loop
 * (NLQueryService.generateQueryPlan): generate → safeParse → on failure,
 * EXACTLY one retry with the Zod error summary injected → typed failure.
 */
import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import {
  validateAndRetry,
  summarizeZodIssues,
} from '../../../../../../src/services/kg/transformers/helpers/validateAndRetry';

const schema = z.object({ name: z.string(), count: z.number() });

const buildRetryPrompt = (original: string, err: string) =>
  `${original}\n\nCORRECTION: ${err}`;

describe('validateAndRetry (Story 51.3)', () => {
  it('returns data without retry when the first attempt validates', async () => {
    const generate = vi
      .fn()
      .mockResolvedValue(JSON.stringify({ name: 'a', count: 1 }));

    const result = await validateAndRetry({
      prompt: 'P',
      generate,
      schema,
      buildRetryPrompt,
    });

    expect(result).toEqual({
      ok: true,
      data: { name: 'a', count: 1 },
      retried: false,
    });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('retries exactly once with the Zod error summary in the prompt', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ name: 'a' })) // missing count
      .mockResolvedValueOnce(JSON.stringify({ name: 'a', count: 2 }));

    const result = await validateAndRetry({
      prompt: 'P',
      generate,
      schema,
      buildRetryPrompt,
    });

    expect(result).toEqual({
      ok: true,
      data: { name: 'a', count: 2 },
      retried: true,
    });
    expect(generate).toHaveBeenCalledTimes(2);
    const retryPrompt = generate.mock.calls[1][0] as string;
    expect(retryPrompt).toContain('CORRECTION:');
    expect(retryPrompt).toContain('count');
    expect(retryPrompt).toContain('P');
  });

  it('returns a typed failure with both raws when both attempts fail validation', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce('first-garbage')
      .mockResolvedValueOnce('second-garbage');

    const result = await validateAndRetry({
      prompt: 'P',
      generate,
      schema,
      buildRetryPrompt,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.raw).toBe('second-garbage');
      expect(result.rawFirstAttempt).toBe('first-garbage');
      expect(result.error).toContain('attempt1');
      expect(result.error).toContain('attempt2');
    }
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('retries on parse failure (unparseable JSON) with the parse error in the prompt', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce('{broken json')
      .mockResolvedValueOnce(JSON.stringify({ name: 'b', count: 3 }));

    const result = await validateAndRetry({
      prompt: 'P',
      generate,
      schema,
      buildRetryPrompt,
    });

    expect(result.ok).toBe(true);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('supports a custom parse stage and non-string prompts (Message[] shape)', async () => {
    type Msg = { role: string; content: string };
    const generate = vi
      .fn()
      .mockResolvedValueOnce('chatter {"name":"c","count":4} trailing');

    const result = await validateAndRetry<Msg[], z.infer<typeof schema>>({
      prompt: [{ role: 'user', content: 'hi' }],
      generate,
      schema,
      parse: (raw) =>
        JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)),
      buildRetryPrompt: (msgs, err) => [
        ...msgs,
        { role: 'user', content: `fix: ${err}` },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.count).toBe(4);
  });

  it('lets an infra throw from generate propagate — no retry, no swallow (AC5)', async () => {
    const generate = vi.fn().mockRejectedValue(new Error('pipeline down'));

    await expect(
      validateAndRetry({ prompt: 'P', generate, schema, buildRetryPrompt })
    ).rejects.toThrow('pipeline down');
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('summarizeZodIssues joins path: message pairs', () => {
    const parsed = schema.safeParse({ name: 1 });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const summary = summarizeZodIssues(parsed.error);
      expect(summary).toContain('name:');
      expect(summary).toContain('count:');
      expect(summary).toContain('; ');
    }
  });

  it('summarizeZodIssues labels root-level issues "(root)" — never a bare double-colon', () => {
    const arraySchema = z.array(z.string());
    const parsed = arraySchema.safeParse({ not: 'an array' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const summary = summarizeZodIssues(parsed.error);
      expect(summary).toMatch(/^\(root\): /);
      expect(summary).not.toContain(' : ');
    }
  });

  it('treats an empty-string generation as a parse failure (retry trigger), not an infra error', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce('')
      .mockResolvedValueOnce(JSON.stringify({ name: 'd', count: 5 }));

    const result = await validateAndRetry({
      prompt: 'P',
      generate,
      schema,
      buildRetryPrompt,
    });

    expect(result.ok).toBe(true);
    expect(generate).toHaveBeenCalledTimes(2);
  });
});

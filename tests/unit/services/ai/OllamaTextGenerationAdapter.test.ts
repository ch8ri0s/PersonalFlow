// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.1: the Ollama-backed TextGenerationPort adapter used by the
 * extraction / sender-classification / dedup prompt services.
 */
import { describe, it, expect, vi } from 'vitest';
import { createOllamaTextGeneration } from '../../../../src/services/ai/helpers/OllamaTextGenerationAdapter';
import { AIModeProviderUnavailableError } from '../../../../src/services/ai/types';

const JSON_HINT = '\n\nPlease provide your response in valid JSON format.';

function generatorReturning(text: string) {
  return { generateText: vi.fn(async (_request: any) => text) };
}

describe('createOllamaTextGeneration', () => {
  it('return_json appends the JSON hint and extracts the first JSON value from a fenced reply', async () => {
    const generator = generatorReturning(
      'Sure:\n```json\n{"is_duplicate": true, "confidence": 0.9}\n```'
    );
    const port = createOllamaTextGeneration(generator, 'dedup');

    const result = await port.generateText('Compare A and B.', {
      return_json: true,
    });

    expect(result).toEqual({
      success: true,
      data: '{"is_duplicate": true, "confidence": 0.9}',
    });
    const request = generator.generateText.mock.calls[0][0];
    expect(request.task).toBe('dedup');
    expect(request.prompt).toBe(`Compare A and B.${JSON_HINT}`);
  });

  it('do_sample:false sends temperature 0 and forwards the token budget', async () => {
    const generator = generatorReturning('{}');
    const port = createOllamaTextGeneration(generator, 'dedup');

    await port.generateText('x', {
      do_sample: false,
      temperature: 0.7,
      max_new_tokens: 180,
    });

    expect(generator.generateText.mock.calls[0][0]).toMatchObject({
      temperature: 0,
      maxOutputTokens: 180,
    });
  });

  it('without return_json the raw text and prompt pass through', async () => {
    const generator = generatorReturning('plain answer');
    const port = createOllamaTextGeneration(generator, 'extraction');

    const result = await port.generateText('x', { temperature: 0.2 });

    expect(result).toEqual({ success: true, data: 'plain answer' });
    expect(generator.generateText.mock.calls[0][0]).toMatchObject({
      prompt: 'x',
      temperature: 0.2,
    });
  });

  it('a generation failure becomes a failed ServiceResult (never throws)', async () => {
    const port = createOllamaTextGeneration(
      {
        generateText: vi.fn(async () => {
          throw new AIModeProviderUnavailableError(
            'ollama',
            'ollama_unreachable'
          );
        }),
      },
      'classification'
    );

    const result = await port.generateText('x');

    expect(result.success).toBe(false);
    expect(result.error).toContain('ollama_unreachable');
  });
});

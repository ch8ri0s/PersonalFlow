// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.1: connection-class and missing-model detection for Ollama
 * errors, plus the extraction fallback's Story 51.3 logging contract.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hoisted = vi.hoisted(() => ({ warn: vi.fn() }));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: hoisted.warn,
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

import {
  isOllamaConnectionError,
  isOllamaModelMissingError,
} from '../../../../src/services/ai/helpers/ollamaErrors';
import { OllamaPromptServices } from '../../../../src/services/ai/helpers/OllamaPromptServices';
import { AIModeProviderUnavailableError } from '../../../../src/services/ai/types';

function withCause<T extends Error>(error: T, cause: unknown): T {
  (error as { cause?: unknown }).cause = cause;
  return error;
}

function refused(): Error {
  return Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:11434'), {
    code: 'ECONNREFUSED',
  });
}

function responseError404(): Error {
  const error = new Error("model 'x' not found");
  error.name = 'ResponseError';
  return Object.assign(error, { status_code: 404 });
}

describe('isOllamaConnectionError', () => {
  it('finds ECONNREFUSED on a nested cause', () => {
    const error = withCause(
      new Error('OllamaError'),
      withCause(new TypeError('fetch failed'), refused())
    );
    expect(isOllamaConnectionError(error)).toBe(true);
  });

  it('follows a RetryError-like lastError chain', () => {
    const retry = Object.assign(new Error('Failed after 1 attempt'), {
      lastError: withCause(new Error('OllamaError'), refused()),
    });
    expect(isOllamaConnectionError(retry)).toBe(true);
  });

  it("treats undici's TypeError('fetch failed') as a connection failure", () => {
    expect(isOllamaConnectionError(new TypeError('fetch failed'))).toBe(true);
  });

  it('a 404 ResponseError is not a connection failure (it is model_missing)', () => {
    const error = withCause(new Error('OllamaError'), responseError404());
    expect(isOllamaConnectionError(error)).toBe(false);
    expect(isOllamaModelMissingError(error)).toBe(true);
  });

  it('unrelated errors are neither', () => {
    const error = new Error('Unexpected token');
    expect(isOllamaConnectionError(error)).toBe(false);
    expect(isOllamaModelMissingError(error)).toBe(false);
    expect(isOllamaConnectionError(null)).toBe(false);
  });
});

describe('OllamaPromptServices.extractEntities (Story 51.3 logging)', () => {
  const embed = vi.fn(async () => new Float32Array(384));

  beforeEach(() => {
    hoisted.warn.mockClear();
  });

  it('a failed generation warns and returns []', async () => {
    const services = new OllamaPromptServices(
      {
        generateText: vi.fn(async () => {
          throw new AIModeProviderUnavailableError(
            'ollama',
            'ollama_unreachable'
          );
        }),
      },
      embed
    );

    await expect(
      services.extractEntities('Sarah Chen works at Stripe', ['Contact'])
    ).resolves.toEqual([]);
    expect(hoisted.warn).toHaveBeenCalledWith(
      expect.stringContaining('LLM extraction FAILED'),
      expect.anything()
    );
  });

  it('a genuine empty extraction returns [] without the failure warning', async () => {
    const services = new OllamaPromptServices(
      { generateText: vi.fn(async () => '[]') },
      embed
    );

    await expect(
      services.extractEntities('Nothing to see here', ['Contact'])
    ).resolves.toEqual([]);
    expect(hoisted.warn).not.toHaveBeenCalledWith(
      expect.stringContaining('LLM extraction FAILED'),
      expect.anything()
    );
  });
});

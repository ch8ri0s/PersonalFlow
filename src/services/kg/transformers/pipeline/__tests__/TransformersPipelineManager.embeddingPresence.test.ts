// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.3 (FR-L21): embeddings readiness is decided by the files on disk,
 * never by calling embed().
 *
 * `existsSync` is driven by a set of present paths: the shared vitest setup
 * replaces `fs` globally, so a real temp directory would not be observable.
 */
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const presentFiles = new Set<string>();

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    existsSync: (file: string) => presentFiles.has(file),
  };
});

import { TransformersPipelineManager } from '../TransformersPipelineManager';
import type { IsolatedInferenceClient } from '../../../../ai/process/protocol';

const MODELS_PATH = '/user-data/models';
const MODEL = 'Xenova/all-MiniLM-L6-v2';
const WEIGHTS = path.join(MODELS_PATH, MODEL, 'onnx', 'model_quantized.onnx');
const TOKENIZER = path.join(MODELS_PATH, MODEL, 'tokenizer.json');

const manager = (
  overrides: Partial<{ modelsPath?: string; cacheModels?: boolean }> = {},
  isolated?: IsolatedInferenceClient
) =>
  new TransformersPipelineManager(
    {
      useLocalModels: true,
      embeddingModel: MODEL,
      cacheModels: true,
      modelsPath: MODELS_PATH,
      ...overrides,
    },
    isolated
  );

describe('TransformersPipelineManager.isEmbeddingModelPresent', () => {
  beforeEach(() => {
    presentFiles.clear();
  });

  it('is true when the q8 weights and tokenizer.json are on disk', () => {
    presentFiles.add(WEIGHTS);
    presentFiles.add(TOKENIZER);
    expect(manager().isEmbeddingModelPresent()).toBe(true);
  });

  it('is false when the model files are absent', () => {
    expect(manager().isEmbeddingModelPresent()).toBe(false);
  });

  it('is false when only the tokenizer is on disk', () => {
    presentFiles.add(TOKENIZER);
    expect(manager().isEmbeddingModelPresent()).toBe(false);
  });

  it('is false when only the weights are on disk', () => {
    presentFiles.add(WEIGHTS);
    expect(manager().isEmbeddingModelPresent()).toBe(false);
  });

  it('assumes ready without a configured modelsPath', () => {
    expect(manager({ modelsPath: undefined }).isEmbeddingModelPresent()).toBe(
      true
    );
    expect(manager({ cacheModels: false }).isEmbeddingModelPresent()).toBe(
      true
    );
  });

  it('never calls embed to decide', () => {
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn(),
      generate: vi.fn(),
      warmupText: vi.fn(),
    };
    expect(manager({}, isolated).isEmbeddingModelPresent()).toBe(false);
    expect(isolated.embed).not.toHaveBeenCalled();
  });
});

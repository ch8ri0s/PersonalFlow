// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { tryEnhancedExtraction } from '../../../../../src/services/kg/chat/ChatEnhancedExtraction';

// Mock dependencies
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('ai', () => ({
  generateText: vi.fn(),
  Output: {
    object: vi.fn().mockReturnValue('mock-output-spec'),
  },
}));

vi.mock(
  '../../../../../src/services/ai/schemas/entity-extraction-schema',
  () => ({
    entityExtractionSchema: {},
  })
);

describe('ChatEnhancedExtraction', () => {
  let mockRegistry: {
    selectModel: ReturnType<typeof vi.fn>;
    getModel: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRegistry = {
      selectModel: vi.fn(),
      getModel: vi.fn(),
    };
  });

  it('should return null when llmRegistry is undefined', async () => {
    const result = await tryEnhancedExtraction(
      'Met John Doe',
      ['Contact'],
      undefined
    );
    expect(result).toBeNull();
  });

  it('should return null when no model is available', async () => {
    mockRegistry.selectModel.mockResolvedValue(null);
    const result = await tryEnhancedExtraction(
      'Met John Doe',
      ['Contact'],
      mockRegistry as any
    );
    expect(result).toBeNull();
  });

  it('should return entities when LLM extraction succeeds', async () => {
    mockRegistry.selectModel.mockResolvedValue('ollama:llama3');
    mockRegistry.getModel.mockReturnValue('mock-model');

    const { generateText } = await import('ai');
    (generateText as ReturnType<typeof vi.fn>).mockResolvedValue({
      output: {
        entities: [
          {
            name: 'John Doe',
            type: 'Contact',
            confidence: 0.95,
            fields: { first_name: 'John', last_name: 'Doe' },
          },
        ],
      },
    });

    const result = await tryEnhancedExtraction(
      'Met John Doe today',
      ['Contact', 'Company'],
      mockRegistry as any
    );

    expect(result).not.toBeNull();
    expect(result).toHaveLength(1);
    expect(result![0].name).toBe('John Doe');
    expect(result![0].type).toBe('Contact');
    expect(result![0].properties.first_name).toBe('John');
  });

  it('should return null when LLM returns empty entities', async () => {
    mockRegistry.selectModel.mockResolvedValue('ollama:llama3');
    mockRegistry.getModel.mockReturnValue('mock-model');

    const { generateText } = await import('ai');
    (generateText as ReturnType<typeof vi.fn>).mockResolvedValue({
      output: { entities: [] },
    });

    const result = await tryEnhancedExtraction(
      'Hello world',
      ['Contact'],
      mockRegistry as any
    );

    expect(result).toBeNull();
  });

  it('should return null and not throw when LLM call fails', async () => {
    mockRegistry.selectModel.mockResolvedValue('ollama:llama3');
    mockRegistry.getModel.mockReturnValue('mock-model');

    const { generateText } = await import('ai');
    (generateText as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('LLM unavailable')
    );

    const result = await tryEnhancedExtraction(
      'Met John Doe',
      ['Contact'],
      mockRegistry as any
    );

    expect(result).toBeNull();
  });

  it('should return null when selectModel throws', async () => {
    mockRegistry.selectModel.mockRejectedValue(
      new Error('Registry not initialized')
    );

    const result = await tryEnhancedExtraction(
      'Met John Doe',
      ['Contact'],
      mockRegistry as any
    );

    expect(result).toBeNull();
  });
});

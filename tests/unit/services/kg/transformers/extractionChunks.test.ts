// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.7: shared extraction chunker — fits, over-by-one, multibyte,
 * rejoin, no-boundary runs, budget derivation and merge dedup.
 */
import { describe, it, expect } from 'vitest';
import {
  EXTRACTION_MAX_OUTPUT_TOKENS,
  EXTRACTION_TEMPLATE_OVERHEAD_TOKENS,
  dedupeExtracted,
  extractionChunkBudget,
  splitForExtraction,
  utf8Bytes,
} from '../../../../../src/services/kg/transformers/helpers/extractionChunks';
import { sanitizeForPrompt } from '../../../../../src/services/kg/transformers/helpers/promptSafety';
import { OLLAMA_NUM_CTX } from '../../../../../src/services/ai/ollamaConfig';

const sanitizedBytes = (chunk: string): number =>
  utf8Bytes(sanitizeForPrompt(chunk, Math.max(chunk.length, 1)));

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function expectWellFormed(chunks: string[], maxBytes: number): void {
  for (const chunk of chunks) {
    expect(chunk.length).toBeGreaterThan(0);
    expect(sanitizedBytes(chunk)).toBeLessThanOrEqual(maxBytes);
    // Never split inside a surrogate pair.
    expect(isHighSurrogate(chunk.charCodeAt(chunk.length - 1))).toBe(false);
    const first = chunk.charCodeAt(0);
    expect(first >= 0xdc00 && first <= 0xdfff).toBe(false);
  }
}

describe('splitForExtraction', () => {
  it('returns text that fits as one chunk', () => {
    const text = 'Sarah Chen, CTO at Stripe. sarah@stripe.com';
    expect(
      splitForExtraction(text, sanitizedBytes(text), sanitizedBytes)
    ).toEqual([text]);
  });

  it('splits text one byte over the budget into two chunks that rejoin', () => {
    const text = 'First paragraph about Sarah.\n\nSecond paragraph about Tom.';
    const budget = sanitizedBytes(text) - 1;
    const chunks = splitForExtraction(text, budget, sanitizedBytes);
    expect(chunks).toHaveLength(2);
    expect(chunks.join('')).toBe(text);
    expectWellFormed(chunks, budget);
  });

  it('prefers paragraph, then line, then sentence, then whitespace boundaries', () => {
    const para = 'Alpha one. Alpha two.\nAlpha three.';
    const text = `${para}\n\n${para}`;
    const paragraphs = splitForExtraction(
      text,
      sanitizedBytes(para) + 2,
      sanitizedBytes
    );
    expect(paragraphs[0]).toBe(`${para}\n\n`);

    const lines = splitForExtraction(
      para,
      sanitizedBytes('Alpha one. Alpha two.') + 1,
      sanitizedBytes
    );
    expect(lines[0]).toBe('Alpha one. Alpha two.\n');

    const sentences = splitForExtraction(
      'Alpha one. Alpha two.',
      12,
      sanitizedBytes
    );
    expect(sentences[0]).toBe('Alpha one. ');

    const words = splitForExtraction(
      'alpha beta gamma delta',
      11,
      sanitizedBytes
    );
    expect(words.join('')).toBe('alpha beta gamma delta');
    expect(words[0]).toBe('alpha beta ');
  });

  it('rejoins long mixed text exactly and keeps every chunk within budget', () => {
    const block =
      'Met Anna Müller at the Zürich meetup. She works at Acme <script>x</script>.\n' +
      'Phone +41 79 123 45 67, email anna@example.com!\n\n';
    const text = block.repeat(120);
    const budget = 1500;
    const chunks = splitForExtraction(text, budget, sanitizedBytes);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(text);
    expectWellFormed(chunks, budget);
  });

  it('holds the byte budget on CJK and emoji text without splitting a surrogate pair', () => {
    const text = '田中さんはトヨタで働いています😀👩‍💻'.repeat(80);
    const budget = 301; // not a multiple of 3 or 4 on purpose
    const chunks = splitForExtraction(text, budget, sanitizedBytes);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('')).toBe(text);
    expectWellFormed(chunks, budget);
  });

  it('hard-splits a run with no boundary', () => {
    const text = 'x'.repeat(1000);
    const chunks = splitForExtraction(text, 300, sanitizedBytes);
    expect(chunks.map((c) => c.length)).toEqual([300, 300, 300, 100]);
    expect(chunks.join('')).toBe(text);
  });

  it('re-splits a chunk whose sanitized form grows past the budget', () => {
    // Backslashes double when sanitized: 200 raw chars → 400 sanitized bytes.
    const text = '\\'.repeat(200);
    const chunks = splitForExtraction(text, 150, sanitizedBytes);
    expect(chunks.join('')).toBe(text);
    expectWellFormed(chunks, 150);
  });

  it('always makes progress, even on a tiny budget', () => {
    const chunks = splitForExtraction('😀😀', 1, (c) => utf8Bytes(c));
    expect(chunks).toEqual(['😀', '😀']);
  });

  it('returns no chunk for empty text and rejects a non-positive budget', () => {
    expect(splitForExtraction('', 10, sanitizedBytes)).toEqual([]);
    expect(() => splitForExtraction('a', 0, sanitizedBytes)).toThrow();
  });
});

describe('extractionChunkBudget', () => {
  it('subtracts output reserve, template overhead, fixed prompt and reserve from num_ctx', () => {
    expect(
      extractionChunkBudget({
        fixedPromptBytes: 1000,
        outputTokens: EXTRACTION_MAX_OUTPUT_TOKENS,
        reserveBytes: 200,
      })
    ).toBe(
      OLLAMA_NUM_CTX -
        EXTRACTION_MAX_OUTPUT_TOKENS -
        EXTRACTION_TEMPLATE_OVERHEAD_TOKENS -
        1000 -
        200
    );
  });

  it('throws when the fixed parts leave no room for text', () => {
    expect(() =>
      extractionChunkBudget({
        fixedPromptBytes: OLLAMA_NUM_CTX,
        outputTokens: 0,
        reserveBytes: 0,
      })
    ).toThrow(/extraction_budget_exhausted/);
  });
});

describe('dedupeExtracted', () => {
  it('dedupes by type + lower-cased trimmed name, first wins', () => {
    const merged = dedupeExtracted([
      { type: 'Contact', name: 'Sarah Chen', properties: { a: 1 } },
      {
        type: 'Contact',
        name: '  sarah chen ',
        properties: { a: 2, email: 's@x.com' },
      },
      { type: 'Company', name: 'Sarah Chen', properties: {} },
      { type: 'Company', name: 'Stripe', properties: {} },
    ]);
    expect(merged).toEqual([
      // First value wins on conflict; a key only the duplicate has is kept.
      {
        type: 'Contact',
        name: 'Sarah Chen',
        properties: { a: 1, email: 's@x.com' },
      },
      { type: 'Company', name: 'Sarah Chen', properties: {} },
      { type: 'Company', name: 'Stripe', properties: {} },
    ]);
  });

  it('fills missing `fields` keys too, and never mutates the inputs', () => {
    const first = { type: 'Contact', name: 'Tom', fields: { phone: '1' } };
    const later = {
      type: 'Contact',
      name: 'tom',
      fields: { phone: '2', email: 't@x.com' },
    };
    const merged = dedupeExtracted([first, later]);
    expect(merged).toEqual([
      {
        type: 'Contact',
        name: 'Tom',
        fields: { phone: '1', email: 't@x.com' },
      },
    ]);
    expect(first.fields).toEqual({ phone: '1' });
  });

  it('adds a bag the first occurrence lacks', () => {
    expect(
      dedupeExtracted([
        { type: 'Contact', name: 'Tom' } as {
          type: string;
          name: string;
          properties?: object;
        },
        { type: 'Contact', name: 'Tom', properties: { email: 't@x.com' } },
      ])
    ).toEqual([
      { type: 'Contact', name: 'Tom', properties: { email: 't@x.com' } },
    ]);
  });
});

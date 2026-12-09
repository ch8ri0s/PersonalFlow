// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.1 (AD-29): LLMProviderRegistry is a stateless delegate.
 *
 * It keeps no client, cache, default model or setting; the delegation itself
 * is exercised in AIProviderManager.port.test.ts. These are the structural
 * invariants: no generation SDK in the registry, and the manager stays
 * module-independent from the registry (it never imports it).
 */
import { describe, it, expect, vi } from 'vitest';

// The base setup mocks `fs` (readFileSync → 'mock-file-content'); this test
// reads real source files.
vi.unmock('fs');

import { readFileSync } from 'node:fs';
import path from 'node:path';

const AI_DIR = path.resolve(__dirname, '../../../../src/services/ai');
const read = (file: string): string => {
  const source = readFileSync(path.join(AI_DIR, file), 'utf8');
  // Guard against a mocked fs silently making the negative checks vacuous.
  expect(source).toContain('SPDX-License-Identifier');
  return source;
};

function importSpecifiers(source: string): string[] {
  return [
    ...source.matchAll(/from\s+'([^']+)'|import\(\s*'([^']+)'\s*\)/g),
  ].map((m) => m[1] ?? m[2]);
}

describe('LLMProviderRegistry structural invariants (AD-29)', () => {
  const registrySource = read('LLMProviderRegistry.ts');

  it('imports only the port type — no AI SDK, Ollama client or cloud SDK', () => {
    expect(importSpecifiers(registrySource)).toEqual(['./GenerationPort']);
    expect(registrySource).toMatch(
      /import type \{[\s\S]*\} from '\.\/GenerationPort'/
    );
  });

  it('reads no setting and defines no default model, URL or cache', () => {
    expect(registrySource).not.toMatch(/getSetting|settingsService/);
    expect(registrySource).not.toMatch(/http:\/\/|DEFAULT_|Cache|TTL/);
  });

  it('AIProviderManager never imports LLMProviderRegistry', () => {
    const managerImports = importSpecifiers(read('AIProviderManager.ts'));
    expect(managerImports.some((s) => s.includes('LLMProviderRegistry'))).toBe(
      false
    );
  });
});

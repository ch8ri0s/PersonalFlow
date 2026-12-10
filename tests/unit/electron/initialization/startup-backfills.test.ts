// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-349: bootstrap starts both sealed startup backfills through one entry
 * point, and `registerServiceHandlers` calls it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const mocks = vi.hoisted(() => ({
  startConsentBackfill: vi.fn(),
  startBlockingKeyRekey: vi.fn(),
  startSuggestionRedactionSweep: vi.fn(),
}));

vi.mock(
  '../../../../src/electron/initialization/consent-backfill-wiring',
  () => ({ startConsentBackfill: mocks.startConsentBackfill })
);
vi.mock(
  '../../../../src/electron/initialization/blocking-key-rekey-wiring',
  () => ({ startBlockingKeyRekey: mocks.startBlockingKeyRekey })
);

vi.mock(
  '../../../../src/electron/initialization/suggestion-redaction-sweep-wiring',
  () => ({ startSuggestionRedactionSweep: mocks.startSuggestionRedactionSweep })
);

import { startStartupBackfills } from '../../../../src/electron/initialization/startup-backfills';

// The shared setup mocks `fs`; read the real source through CJS require.
const realFs = createRequire(import.meta.url)(
  'node:fs'
) as typeof import('node:fs');
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** The body of `registerServiceHandlers` in src/main/index.ts. */
function registerServiceHandlersBody(): string {
  const source = realFs.readFileSync(
    join(REPO_ROOT, 'src/main/index.ts'),
    'utf8'
  );
  // Comments must not satisfy the checks below.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const start = code.indexOf('async function registerServiceHandlers(');
  expect(start).toBeGreaterThan(-1);
  // The body ends at the next top-level declaration.
  const nextTopLevel =
    /\n(?:export |async function |function |const |let |class )/g;
  nextTopLevel.lastIndex = start + 1;
  const end = nextTopLevel.exec(code)?.index;
  return code.slice(start, end);
}

vi.mock('../../../../src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

describe('startStartupBackfills (DW-349)', () => {
  beforeEach(() => {
    mocks.startConsentBackfill.mockReset();
    mocks.startBlockingKeyRekey.mockReset();
    mocks.startSuggestionRedactionSweep.mockReset();
  });

  it('starts the consent backfill and the blocking-key re-key with the services bag', () => {
    const services = { db: {}, kgSettingsService: {} } as never;
    startStartupBackfills(services);
    expect(mocks.startConsentBackfill).toHaveBeenCalledWith(services);
    expect(mocks.startBlockingKeyRekey).toHaveBeenCalledWith(services);
    expect(mocks.startSuggestionRedactionSweep).toHaveBeenCalledWith(services);
  });

  it('still starts the redaction sweep when the re-key start throws (DW-335)', () => {
    mocks.startBlockingKeyRekey.mockImplementation(() => {
      throw new Error('boom');
    });
    const services = {} as never;
    expect(() => startStartupBackfills(services)).not.toThrow();
    expect(mocks.startSuggestionRedactionSweep).toHaveBeenCalledWith(services);
  });

  it('still starts the re-key when the consent start throws synchronously', () => {
    mocks.startConsentBackfill.mockImplementation(() => {
      throw new Error('boom');
    });
    const services = {} as never;
    expect(() => startStartupBackfills(services)).not.toThrow();
    expect(mocks.startBlockingKeyRekey).toHaveBeenCalledWith(services);
  });

  it('is called by registerServiceHandlers in the main bootstrap', () => {
    const body = registerServiceHandlersBody();
    expect(body).toContain('startStartupBackfills(services)');
    // The handlers are registered first and the renderer's ready signal
    // follows: the backfills start after registration and must not delay or
    // abort it.
    expect(body.indexOf('registerHandlersWithFactory(')).toBeLessThan(
      body.indexOf('startStartupBackfills(services)')
    );
  });

  it('Story 92.9: registerServiceHandlers starts the launch repair after the handlers are registered', () => {
    const body = registerServiceHandlersBody();
    const call = body.indexOf(
      'void startAssistantRepair({ links: backgroundMode })'
    );
    expect(call).toBeGreaterThan(-1);
    expect(body.indexOf('registerHandlersWithFactory(')).toBeLessThan(call);
  });
});

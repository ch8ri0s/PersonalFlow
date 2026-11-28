// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — the startup wiring runs the redaction sweep over the service bag's
 * suggestion repository, and never throws into bootstrap.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  runSweep: vi.fn(),
  warn: vi.fn(),
}));

vi.mock(
  '../../../../src/services/kg/workflows/suggestionApproval/contactSuggestionRedactionSweep',
  () => ({ runContactSuggestionRedactionSweep: mocks.runSweep })
);
vi.mock('../../../../src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: mocks.warn, info: vi.fn(), debug: vi.fn() },
}));

import { startSuggestionRedactionSweep } from '../../../../src/electron/initialization/suggestion-redaction-sweep-wiring';

describe('startSuggestionRedactionSweep (DW-335)', () => {
  beforeEach(() => {
    mocks.runSweep.mockReset();
    mocks.warn.mockReset();
  });

  it('runs the sweep over the suggestion repository', () => {
    mocks.runSweep.mockResolvedValue({ redacted: 0, failed: 0 });
    const suggestionRepository = { fake: 'repo' };
    startSuggestionRedactionSweep({ suggestionRepository });
    expect(mocks.runSweep).toHaveBeenCalledWith(suggestionRepository);
  });

  it('warns and does nothing without a repository', () => {
    startSuggestionRedactionSweep({});
    expect(mocks.runSweep).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalled();
  });

  it('logs a rejected sweep instead of rejecting into bootstrap', async () => {
    mocks.runSweep.mockRejectedValue(new Error('boom'));
    expect(() =>
      startSuggestionRedactionSweep({ suggestionRepository: {} })
    ).not.toThrow();
    await vi.waitFor(() => expect(mocks.warn).toHaveBeenCalled());
  });
});

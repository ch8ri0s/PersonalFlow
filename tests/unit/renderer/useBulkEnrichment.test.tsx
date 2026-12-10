// SPDX-License-Identifier: EUPL-1.2
/**
 * useBulkEnrichment — the start call reaches main in the shape its schema
 * validates. Drives the REAL companyClient over a mocked window.kg.invoke and
 * parses the captured payload with the REAL companyBulkEnrichmentSchema.
 *
 * Regression: the hook passed a bare id array, which the client forwarded
 * as-is; the schema wants `{ selected_company_ids }`, so every bulk
 * enrichment failed with VALIDATION_ERROR.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { useBulkEnrichment } from '../../../src/renderer/src/components/Company/hooks/useBulkEnrichment';
import { companyBulkEnrichmentSchema } from '../../../src/electron/validation/featureSchemas';

const invoke = vi.fn();

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ success: true, data: null });
  (window as unknown as { kg: unknown }).kg = {
    invoke,
    on: vi.fn(() => () => {}),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
  };
});

afterEach(() => {
  delete (window as unknown as { kg?: unknown }).kg;
});

function startCall() {
  const call = invoke.mock.calls.find(
    ([channel]) => channel === 'company:bulkEnrichment'
  );
  expect(call, 'company:bulkEnrichment was invoked').toBeDefined();
  return call![1];
}

describe('useBulkEnrichment.startBulkEnrichment', () => {
  it('sends the selected ids as an object the main schema accepts', async () => {
    const { result } = renderHook(() =>
      useBulkEnrichment(true, ['co-1', 'co-2'])
    );

    await act(async () => {
      await result.current.startBulkEnrichment();
    });

    const payload = startCall();
    expect(payload).toEqual({ selected_company_ids: ['co-1', 'co-2'] });
    expect(companyBulkEnrichmentSchema.safeParse(payload).success).toBe(true);
    expect(result.current.isRunning).toBe(true);
  });

  it('marks the run failed when main refuses', async () => {
    invoke.mockResolvedValue({ success: false, error: 'nope' });
    const { result } = renderHook(() => useBulkEnrichment(true, ['co-1']));

    await act(async () => {
      await result.current.startBulkEnrichment();
    });

    expect(result.current.isRunning).toBe(false);
    expect(result.current.progress?.status).toBe('failed');
    expect(result.current.progress?.errors).toEqual(['nope']);
  });
});

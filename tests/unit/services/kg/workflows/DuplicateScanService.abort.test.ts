// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — runFullScan honours AbortSignal during block processing.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { DuplicateScanService } from '../../../../../src/services/kg/workflows/DuplicateScanService';
import {
  buildDuplicateScanDb as buildMockDb,
  contactRow as row,
} from '../../../../helpers/duplicateScanDbMock';

describe('DuplicateScanService AbortSignal (PERF-02)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const contacts = [
    row('c1', { first_name: 'A', last_name: 'One', email: 'a@example.com' }),
    row('c2', { first_name: 'B', last_name: 'Two', email: 'b@example.com' }),
    row('c3', { first_name: 'C', last_name: 'Three', email: 'c@example.com' }),
  ];

  it('returns CANCELLED when signal is already aborted before the scan', async () => {
    const { db } = buildMockDb(contacts);
    const service = new DuplicateScanService(db as never);
    const controller = new AbortController();
    controller.abort();

    const result = await service.runFullScan({ signal: controller.signal });

    expect(result.success).toBe(false);
    expect(result.code).toBe('CANCELLED');
    expect(result.error).toMatch(/cancelled|aborted/i);
  });

  it('returns CANCELLED when signal aborts during block processing', async () => {
    // Many first-letter blocks so abort after the first block is observable
    const many = Array.from({ length: 26 }, (_, i) => {
      const letter = String.fromCodePoint(65 + i);
      return row(`c-${letter}`, {
        first_name: letter,
        last_name: 'Person',
        email: `${letter.toLowerCase()}@example.com`,
      });
    });
    const { db } = buildMockDb(many);
    const service = new DuplicateScanService(db as never);
    const controller = new AbortController();

    const pairsSpy = vi
      .spyOn(
        DuplicateScanService.prototype as unknown as {
          processBlockPairs: (...args: unknown[]) => void;
        },
        'processBlockPairs'
      )
      .mockImplementation(() => {
        controller.abort();
      });

    const result = await service.runFullScan({
      signal: controller.signal,
      timeout_ms: 60_000,
    });

    expect(pairsSpy).toHaveBeenCalled();
    expect(result.success).toBe(false);
    expect(result.code).toBe('CANCELLED');
  });

  it('completes successfully when signal is never aborted', async () => {
    const { db } = buildMockDb(contacts);
    const service = new DuplicateScanService(db as never);
    const controller = new AbortController();

    const result = await service.runFullScan({ signal: controller.signal });

    expect(result.success).toBe(true);
    expect(result.data?.total_entities).toBe(3);
  });
});

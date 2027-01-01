// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.3 — keeping "I know them" through a merge: the survivor is
 * marked when the duplicate was, reopening its ended marker if needed.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  isKnownPersonally,
  keepKnownPersonallyOnSurvivor,
} from '../../../../../../src/services/kg/workflows/merge/mergeKnownPersonally';

function port(known: Record<string, boolean>, setOk = true) {
  return {
    getKnownPersonally: vi.fn(async (id: string) => ({
      success: true,
      data: { contact_id: id, known_personally: known[id] === true },
    })),
    setKnownPersonally: vi.fn(async (id: string) =>
      setOk
        ? { success: true, data: { contact_id: id, known_personally: true } }
        : { success: false, error: 'refused' }
    ),
  };
}

describe('mergeKnownPersonally (Story 95.3)', () => {
  it('reads false when the service has no getKnownPersonally', async () => {
    expect(await isKnownPersonally({}, 'a')).toBe(false);
  });

  it('reads the stored flag', async () => {
    const svc = port({ a: true });
    expect(await isKnownPersonally(svc, 'a')).toBe(true);
    expect(await isKnownPersonally(svc, 'b')).toBe(false);
  });

  it('marks the survivor when the duplicate was known and it is not', async () => {
    const svc = port({});
    await keepKnownPersonallyOnSurvivor(svc, 'survivor', true);
    expect(svc.setKnownPersonally).toHaveBeenCalledWith(
      'survivor',
      true,
      expect.any(String)
    );
  });

  it('writes nothing when the duplicate was not known', async () => {
    const svc = port({});
    await keepKnownPersonallyOnSurvivor(svc, 'survivor', false);
    expect(svc.getKnownPersonally).not.toHaveBeenCalled();
    expect(svc.setKnownPersonally).not.toHaveBeenCalled();
  });

  it('writes nothing when the survivor is already marked', async () => {
    const svc = port({ survivor: true });
    await keepKnownPersonallyOnSurvivor(svc, 'survivor', true);
    expect(svc.setKnownPersonally).not.toHaveBeenCalled();
  });

  it('is a no-op on a service without setKnownPersonally', async () => {
    await expect(
      keepKnownPersonallyOnSurvivor({}, 'survivor', true)
    ).resolves.toBeUndefined();
  });

  it('throws when the survivor cannot be marked, so the merge rolls back', async () => {
    const svc = port({}, false);
    await expect(
      keepKnownPersonallyOnSurvivor(svc, 'survivor', true)
    ).rejects.toThrow(/refused/);
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * A failed contact delete is a mutation error: it is notified and re-thrown,
 * and never written to `localError` (which the table shows as a failed load,
 * hiding every row).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { executeDeleteContact } from '../../../../src/renderer/src/pages/contacts/helpers/contactOperations';

const makeOptions = () => ({
  setSubmitting: vi.fn(),
  setLocalError: vi.fn(),
  trackFeatureUsage: vi.fn(),
  clearCache: vi.fn(),
  refetch: vi.fn(),
  notifyError: vi.fn(),
});

describe('executeDeleteContact', () => {
  it('notifies and re-throws on failure without setting the load error', async () => {
    const options = makeOptions();
    const failure = new Error('FOREIGN KEY constraint failed');
    const deleteContact = vi.fn().mockRejectedValue(failure);

    await expect(
      executeDeleteContact('contact-1', deleteContact, options)
    ).rejects.toBe(failure);

    expect(options.notifyError).toHaveBeenCalledWith(
      'FOREIGN KEY constraint failed'
    );
    expect(options.setLocalError.mock.calls).toEqual([[null]]);
    expect(options.refetch).not.toHaveBeenCalled();
    expect(options.setSubmitting).toHaveBeenLastCalledWith(false);
  });

  it('refetches and tracks on success', async () => {
    const options = makeOptions();
    const deleteContact = vi.fn().mockResolvedValue(undefined);

    await executeDeleteContact('contact-1', deleteContact, options);

    expect(deleteContact).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'delete',
      id: 'contact-1',
    });
    expect(options.trackFeatureUsage).toHaveBeenCalledWith('contact_deleted');
    expect(options.refetch).toHaveBeenCalledTimes(1);
    expect(options.notifyError).not.toHaveBeenCalled();
  });
});

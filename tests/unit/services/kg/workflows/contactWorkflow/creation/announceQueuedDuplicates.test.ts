// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-303: the announcement for a group the background duplicate check
 * queued — the Apple port's shape, a no-op without a port, and a throwing
 * port is logged on its own line rather than as a failed check.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  CONTACT_CREATE_DEDUP_CHECK_ID,
  queuedDuplicatesAnnouncer,
} from '../../../../../../../src/services/kg/workflows/contactWorkflow/creation/announceQueuedDuplicates';
import { createRecordingGraphChangePort } from '../../../../../../../src/services/kg/graphChange';
import { logger } from '../../../../../../../src/utils/logger';

describe('queuedDuplicatesAnnouncer (DW-303)', () => {
  it('emits one Contact refresh with the synthetic id', () => {
    const port = createRecordingGraphChangePort();

    queuedDuplicatesAnnouncer(port)();

    expect(port.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [CONTACT_CREATE_DEDUP_CHECK_ID],
      },
    ]);
  });

  it('is a no-op without a port', () => {
    expect(() => queuedDuplicatesAnnouncer()()).not.toThrow();
  });

  it('logs a throwing port on its own line and never throws', () => {
    const announce = queuedDuplicatesAnnouncer({
      emit: () => {
        throw new Error('renderer gone');
      },
    });

    expect(() => announce()).not.toThrow();
    expect(logger.warn).toHaveBeenCalledWith(
      'Background duplicate check announcement failed',
      { error: 'renderer gone' }
    );
    expect(logger.error).not.toHaveBeenCalled();
  });
});

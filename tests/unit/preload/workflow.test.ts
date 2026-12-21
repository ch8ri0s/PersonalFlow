// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Stub `electron` BEFORE importing the SUT — `preload/workflow.ts` imports
// from 'electron' at module-init time.
const invokeMock = vi.fn();
vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import { workflowAPI } from '../../../src/main/preload/workflow';

describe('preload workflow.mergeEntities', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ success: true });
  });

  it('sends the keys workflowMergeEntitiesSchema validates', async () => {
    await workflowAPI.mergeEntities({
      primaryEntityId: 'p-1',
      duplicateEntityIds: ['d-1', 'd-2'],
    });
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('kg:workflow:mergeEntities', {
      primary_entity_id: 'p-1',
      duplicate_entity_ids: ['d-1', 'd-2'],
    });
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * Seam test: renderer direct clients → real preload bridges → ipcRenderer.
 *
 * `mergeDirectClient` and `duplicateDirectClient` snake-case every outgoing
 * key before calling `window.kg.<namespace>.<method>`. The preload bridges
 * must therefore read snake_case keys. Testing either side alone (as
 * tests/unit/preload/merge.test.ts does, with hand-written snake_case input)
 * cannot see a casing mismatch between them. That mismatch shipped in
 * v2.0.4: the preload read `params.duplicateEntityIds`, got undefined, and
 * every two-record merge failed with "duplicateEntityIds is not iterable"
 * before reaching the main process.
 *
 * Here the REAL client config drives the REAL preload, and the captured
 * payload is parsed with the handler's own Zod schema, so a drift on either
 * side fails this test.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const invokeMock = vi.fn();
vi.mock('electron', () => ({
  ipcRenderer: {
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import { mergeAPI } from '../../../src/main/preload/merge';
import { duplicateAPI } from '../../../src/main/preload/duplicate';
import {
  mergeDirectClient,
  duplicateDirectClient,
} from '../../../src/renderer/src/ipc/clients';
import {
  MergeExecuteRequestSchema,
  MergePreviewRequestSchema,
  MergeValidateRequestSchema,
} from '../../../specs/002-dedup-merge-optimization/contracts/merge-operations.contract';

const lastPayload = (channel: string): unknown => {
  const call = invokeMock.mock.calls.find(([c]) => c === channel);
  expect(call, `no ipcRenderer.invoke on ${channel}`).toBeDefined();
  return call?.[1];
};

// Exactly what the merge hooks pass (camelCase, see useMergeExecution).
const twoRecordMerge = {
  primaryEntityId: 'olivier-a',
  duplicateEntityIds: ['olivier-b'],
  fieldSelections: { firstName: 'olivier-b' },
};

describe('merge seam: mergeDirectClient → preload mergeAPI → IPC', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue({ success: true, data: {} });
    Object.defineProperty(globalThis, 'window', {
      value: { kg: { merge: mergeAPI, duplicate: duplicateAPI } },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      value: {},
      writable: true,
      configurable: true,
    });
  });

  it('execute reaches merge:execute with both ids, accepted by the handler schema', async () => {
    const result = await mergeDirectClient.execute({
      ...twoRecordMerge,
      createSnapshot: true,
    });

    expect(result.success).toBe(true);
    const payload = lastPayload('merge:execute');
    expect(payload).toEqual({
      source_entity_ids: ['olivier-a', 'olivier-b'],
      field_selections: { first_name: 'olivier-b' },
    });
    expect(MergeExecuteRequestSchema.safeParse(payload).success).toBe(true);
  });

  it('preview reaches merge:preview with a payload the handler accepts', async () => {
    const result = await mergeDirectClient.preview(twoRecordMerge);

    expect(result.success).toBe(true);
    const payload = lastPayload('merge:preview');
    expect(MergePreviewRequestSchema.safeParse(payload).success).toBe(true);
  });

  it('validate reaches merge:validate with a payload the handler accepts', async () => {
    const result = await mergeDirectClient.validate(twoRecordMerge);

    expect(result.success).toBe(true);
    const payload = lastPayload('merge:validate');
    expect(MergeValidateRequestSchema.safeParse(payload).success).toBe(true);
  });

  it('createManualGroup (first step of a manual contact merge) forwards ids and type', async () => {
    const result = await duplicateDirectClient.createManualGroup({
      entityIds: ['olivier-a', 'olivier-b'],
      entityType: 'Contact',
    });

    expect(result.success).toBe(true);
    expect(lastPayload('duplicate:create-manual-group')).toEqual({
      entity_ids: ['olivier-a', 'olivier-b'],
      entity_type: 'Contact',
    });
  });
});

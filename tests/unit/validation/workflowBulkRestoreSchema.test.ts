// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { workflowBulkRestoreSchema } from '../../../src/electron/validation/workflowSchemas';

/**
 * Bulk-restore snapshots cross the IPC boundary in backend snake_case
 * (`deleted_at`), matching the single-entity restore schema and the key
 * shape the renderer's IPC client produces after its camelCase→snake_case
 * request transform. The schema previously required camelCase `deletedAt`,
 * which made every toast-Undo restore fail Zod validation (nothing was
 * restored) — these tests pin the corrected contract from both sides.
 */
const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const DELETED_AT = '2026-08-08T10:00:00.000Z';

describe('workflowBulkRestoreSchema', () => {
  it('accepts snake_case (id, deleted_at) snapshots', () => {
    const result = workflowBulkRestoreSchema.safeParse({
      snapshots: [
        { id: VALID_UUID_1, deleted_at: DELETED_AT },
        { id: VALID_UUID_2, deleted_at: '2026-08-08T10:00:00.100Z' },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.snapshots[0].deleted_at).toBe(DELETED_AT);
    }
  });

  it('rejects camelCase deletedAt snapshots (pre-fix renderer shape)', () => {
    const result = workflowBulkRestoreSchema.safeParse({
      snapshots: [{ id: VALID_UUID_1, deletedAt: DELETED_AT }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty deleted_at timestamp', () => {
    const result = workflowBulkRestoreSchema.safeParse({
      snapshots: [{ id: VALID_UUID_1, deleted_at: '' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a snapshot missing deleted_at entirely', () => {
    const result = workflowBulkRestoreSchema.safeParse({
      snapshots: [{ id: VALID_UUID_1 }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-UUID id', () => {
    const result = workflowBulkRestoreSchema.safeParse({
      snapshots: [{ id: 'not-a-uuid', deleted_at: DELETED_AT }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty snapshots array', () => {
    const result = workflowBulkRestoreSchema.safeParse({ snapshots: [] });
    expect(result.success).toBe(false);
  });

  it('rejects more than 500 snapshots', () => {
    const snapshots = Array.from({ length: 501 }, () => ({
      id: VALID_UUID_1,
      deleted_at: DELETED_AT,
    }));
    const result = workflowBulkRestoreSchema.safeParse({ snapshots });
    expect(result.success).toBe(false);
  });
});

import { describe, it, expect, vi } from 'vitest';
import { runAddNote } from '../../../../src/cli/commands/add-note';
import { ErrorCode } from '../../../../src/cli/lib/output';

describe('runAddNote', () => {
  it('adds a note and returns success', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'uuid-1',
            properties: { first_name: 'Jane', last_name: 'Doe' },
          },
        }),
      },
      contactWorkflowService: {
        addNote: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'note-1' } }),
      },
    } as any;

    const result = await runAddNote(mockServices, 'standalone', {
      entity_id: 'uuid-1',
      content: 'Met at VivaTech',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.entity_id).toBe('uuid-1');
      expect(result.data.content).toBe('Met at VivaTech');
    }
  });

  it('returns ENTITY_NOT_FOUND when entity missing', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({ success: false }),
      },
      contactWorkflowService: {},
    } as any;

    const result = await runAddNote(mockServices, 'standalone', {
      entity_id: 'missing-id',
      content: 'test',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCode.ENTITY_NOT_FOUND);
    }
  });

  it('returns error when addNote fails', async () => {
    const mockServices = {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'uuid-1', properties: {} },
        }),
      },
      contactWorkflowService: {
        addNote: vi
          .fn()
          .mockResolvedValue({ success: false, error: 'Write failed' }),
      },
    } as any;

    const result = await runAddNote(mockServices, 'standalone', {
      entity_id: 'uuid-1',
      content: 'test',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCode.INTERNAL_ERROR);
    }
  });
});

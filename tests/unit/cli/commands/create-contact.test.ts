import { describe, it, expect, vi } from 'vitest';
import { runCreateContact } from '../../../../src/cli/commands/create-contact';
import { ErrorCode } from '../../../../src/cli/lib/output';

describe('runCreateContact', () => {
  const baseInput = {
    first_name: 'Jane',
    last_name: 'Doe',
  };

  it('creates a contact and returns success envelope', async () => {
    const mockServices = {
      contactWorkflowService: {
        createContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            entity: {
              id: 'uuid-1',
              properties: { first_name: 'Jane', last_name: 'Doe' },
            },
          },
        }),
      },
    } as any;

    const result = await runCreateContact(
      mockServices,
      'standalone',
      baseInput,
      false
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.entity_id).toBe('uuid-1');
      expect(result.data.name).toBe('Jane Doe');
    }
  });

  it('returns DUPLICATE_DETECTED when duplicates found', async () => {
    const mockServices = {
      contactWorkflowService: {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          data: {
            duplicates: [
              {
                id: 'dup-1',
                properties: { first_name: 'Jane', last_name: 'Doe' },
                score: 0.95,
              },
            ],
          },
          error: 'Duplicates found',
        }),
      },
    } as any;

    const result = await runCreateContact(
      mockServices,
      'standalone',
      baseInput,
      false
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCode.DUPLICATE_DETECTED);
      expect(result.data?.duplicates).toHaveLength(1);
    }
  });

  it('skips duplicate check with force flag', async () => {
    const mockServices = {
      contactWorkflowService: {
        createContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            entity: {
              id: 'uuid-2',
              properties: { first_name: 'Jane', last_name: 'Doe' },
            },
          },
        }),
      },
    } as any;

    await runCreateContact(mockServices, 'standalone', baseInput, true);
    expect(
      mockServices.contactWorkflowService.createContact
    ).toHaveBeenCalledWith(
      expect.objectContaining({ skip_duplicate_check: true })
    );
  });

  it('returns error on service failure', async () => {
    const mockServices = {
      contactWorkflowService: {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          error: 'Database write failed',
        }),
      },
    } as any;

    const result = await runCreateContact(
      mockServices,
      'standalone',
      baseInput,
      false
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCode.INTERNAL_ERROR);
    }
  });
});

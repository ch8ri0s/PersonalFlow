// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactCreationWorkflow — a failed entity create logs field names, never
 * values. On the sync path contact_data is a third-party account's contact,
 * and the failure is logged twice: once where createEntity fails, and again
 * by the workflow's outer catch, which logs the DatabaseError with its
 * details.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../../../src/utils/logger', () => ({ logger: mockLogger }));

import { ContactCreationWorkflow } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow';
import type { ContactCreationWorkflowServices } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.types';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';

const PII = ['Alicia', 'Zwahlen', 'alicia.zwahlen@example.com', '+41791234567'];

function buildWorkflow() {
  const services = {
    entityService: {
      createEntity: vi
        .fn()
        .mockResolvedValue({ success: false, error: 'constraint failed' }),
      batchGet: vi.fn(),
    },
    searchService: { findDuplicates: vi.fn() },
    transactionManager: {
      withTransaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})),
    },
    validationService: new ValidationService(),
    contactRelationService: {
      createContactRelations: vi.fn().mockResolvedValue([]),
    },
    duplicateDetectionService: { checkSingleContact: vi.fn() },
  } as unknown as ContactCreationWorkflowServices;
  return new ContactCreationWorkflow(services);
}

describe('ContactCreationWorkflow — failure logging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it('logs field names and the error, but no contact values', async () => {
    const result = await buildWorkflow().createContact({
      contact_data: {
        first_name: 'Alicia',
        last_name: 'Zwahlen',
        emails: [{ address: 'alicia.zwahlen@example.com' }],
        phones: [{ number: '+41791234567' }],
        source: 'outlook',
      },
      skip_deduplication: true,
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/constraint failed/);

    const createFailure = mockLogger.error.mock.calls.find(
      ([message]) => message === 'Failed to create contact entity'
    );
    expect(createFailure?.[1]).toEqual({
      fields: ['first_name', 'last_name', 'emails', 'phones', 'source'],
      operation: 'createContact',
      error: 'constraint failed',
    });

    const outerFailure = mockLogger.error.mock.calls.find(
      ([message]) => message === 'Contact creation workflow failed:'
    );
    expect(outerFailure).toBeDefined();

    const logged = JSON.stringify(
      mockLogger.error.mock.calls.map(([message, payload]) => [
        message,
        payload,
        (payload as { details?: unknown })?.details,
      ])
    );
    for (const value of PII) {
      expect(logged).not.toContain(value);
    }
  });
});

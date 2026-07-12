// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactInlineEdit is a thin wrapper over useEntityInlineEdit. The generic
 * edit lifecycle — optimistic update, rollback, snake_case IPC transform, XSS
 * sanitization, undo/redo, stack cap, expiry — is exhaustively covered in
 * useEntityInlineEdit.test.ts and is NOT re-tested here. This suite covers only
 * what the wrapper actually adds: Contact-specific config (required `firstName`,
 * the `email` validator, and the `Contact` entity-type name).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContactInlineEdit } from '../useContactInlineEdit';
import type { Contact } from '../../../types/contacts';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg.entity.update
const mockEntityUpdate = vi.fn();
const originalWindow = global.window;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(global, 'window', {
    value: {
      ...originalWindow,
      kg: {
        entity: {
          update: mockEntityUpdate,
        },
      },
    },
    writable: true,
  });
  mockEntityUpdate.mockResolvedValue({ success: true, data: {} });
});

afterEach(() => {
  Object.defineProperty(global, 'window', {
    value: originalWindow,
    writable: true,
  });
});

describe('useContactInlineEdit (Contact-specific wrapper config)', () => {
  const createMockContact = (overrides?: Partial<Contact>): Contact =>
    ({
      id: 'contact-123',
      firstName: 'John',
      lastName: 'Doe',
      bio: 'Software engineer',
      email: 'john@example.com',
      ...overrides,
    }) as Contact;

  it('wires firstName as a required field', async () => {
    const contact = createMockContact();
    const setContact = vi.fn();

    const { result } = renderHook(() =>
      useContactInlineEdit({ contact, setContact })
    );

    await expect(
      act(async () => {
        await result.current.updateField('firstName', '');
      })
    ).rejects.toThrow('firstName is required');

    expect(mockEntityUpdate).not.toHaveBeenCalled();
  });

  it('rejects an invalid email through the wired email validator', async () => {
    const contact = createMockContact();
    const setContact = vi.fn();

    const { result } = renderHook(() =>
      useContactInlineEdit({ contact, setContact })
    );

    await expect(
      act(async () => {
        await result.current.updateField('email', 'not-an-email');
      })
    ).rejects.toThrow('Invalid email format');

    // Validation must block the save — a malformed email never reaches the DB.
    expect(mockEntityUpdate).not.toHaveBeenCalled();
  });

  it('saves a valid email through to the backend', async () => {
    const contact = createMockContact();
    const setContact = vi.fn();

    const { result } = renderHook(() =>
      useContactInlineEdit({ contact, setContact })
    );

    await act(async () => {
      await result.current.updateField('email', 'jane@example.com');
    });

    // A valid email passes the validator and delegates to useEntityInlineEdit.
    expect(mockEntityUpdate).toHaveBeenCalledWith({
      id: 'contact-123',
      updates: { email: 'jane@example.com' },
    });
  });

  it('uses the Contact entity-type name in error messages', async () => {
    const setContact = vi.fn();

    const { result } = renderHook(() =>
      useContactInlineEdit({ contact: null, setContact })
    );

    await expect(
      act(async () => {
        await result.current.updateField('bio', 'value');
      })
    ).rejects.toThrow('No contact loaded');
  });
});

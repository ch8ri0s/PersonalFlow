/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLinkedInFirstImport } from '../../../src/renderer/src/hooks/app/useLinkedInFirstImport';

describe('useLinkedInFirstImport', () => {
  let eventHandlers: Record<string, (data?: any) => void>;
  let mockUnsubscribe: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    eventHandlers = {};
    mockUnsubscribe = vi.fn();

    (window.kg.on as ReturnType<typeof vi.fn>).mockImplementation(
      (channel: string, handler: (data?: any) => void) => {
        eventHandlers[channel] = handler;
        return mockUnsubscribe;
      }
    );
  });

  describe('Initial state', () => {
    it('starts with firstContact null, isWaiting true, hasImported false', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      expect(result.current.firstContact).toBeNull();
      expect(result.current.isWaiting).toBe(true);
      expect(result.current.hasImported).toBe(false);
    });
  });

  describe('IPC listener registration', () => {
    it('registers a listener on the linkedin:contact-imported channel', () => {
      renderHook(() => useLinkedInFirstImport());

      expect(window.kg.on).toHaveBeenCalledWith(
        'linkedin:contact-imported',
        expect.any(Function)
      );
    });
  });

  describe('Handles contact import event', () => {
    it('extracts name, company, and title from a full contact payload', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'Jane',
              last_name: 'Doe',
              company: 'Acme',
              job_title: 'CTO',
            },
          },
        });
      });

      expect(result.current.firstContact).toEqual({
        name: 'Jane Doe',
        company: 'Acme',
        title: 'CTO',
      });
      expect(result.current.hasImported).toBe(true);
      expect(result.current.isWaiting).toBe(false);
    });

    it('joins first and last name with a space', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'John',
              last_name: 'Smith',
            },
          },
        });
      });

      expect(result.current.firstContact?.name).toBe('John Smith');
    });

    it('uses only first_name when last_name is absent', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'Cher',
            },
          },
        });
      });

      expect(result.current.firstContact?.name).toBe('Cher');
    });

    it('defaults company and title to empty string when absent', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'Jane',
              last_name: 'Doe',
            },
          },
        });
      });

      expect(result.current.firstContact?.company).toBe('');
      expect(result.current.firstContact?.title).toBe('');
    });
  });

  describe('Handles missing properties', () => {
    it('sets name to "Unknown" when contact is null', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({ contact: null });
      });

      expect(result.current.firstContact?.name).toBe('Unknown');
    });

    it('sets name to "Unknown" when contact is undefined', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({});
      });

      expect(result.current.firstContact?.name).toBe('Unknown');
    });

    it('sets name to empty string when properties are missing (contact object exists)', () => {
      // The hook only falls back to 'Unknown' when contact itself is null/undefined.
      // When contact exists but has no name properties, filter(Boolean).join(' ') returns ''.
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {},
        });
      });

      expect(result.current.firstContact?.name).toBe('');
    });

    it('sets name to empty string when both first_name and last_name are absent', () => {
      // Same reasoning: contact exists, so the name join path runs and yields ''.
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              company: 'Acme',
            },
          },
        });
      });

      expect(result.current.firstContact?.name).toBe('');
    });
  });

  describe('Cleanup on unmount', () => {
    it('calls the unsubscribe function returned by window.kg.on', () => {
      const { unmount } = renderHook(() => useLinkedInFirstImport());

      unmount();

      expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('Ignores subsequent imports', () => {
    it('keeps firstContact unchanged after the first import event', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'Jane',
              last_name: 'Doe',
              company: 'Acme',
              job_title: 'CTO',
            },
          },
        });
      });

      const firstSnapshot = result.current.firstContact;

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: {
            properties: {
              first_name: 'Bob',
              last_name: 'Builder',
              company: 'BuildCo',
              job_title: 'Engineer',
            },
          },
        });
      });

      // firstContact must not change after the second event
      expect(result.current.firstContact).toEqual(firstSnapshot);
      expect(result.current.firstContact?.name).toBe('Jane Doe');
    });

    it('keeps hasImported true after subsequent events', () => {
      const { result } = renderHook(() => useLinkedInFirstImport());

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: { properties: { first_name: 'Jane' } },
        });
      });

      act(() => {
        eventHandlers['linkedin:contact-imported']({
          contact: { properties: { first_name: 'Bob' } },
        });
      });

      expect(result.current.hasImported).toBe(true);
    });
  });
});

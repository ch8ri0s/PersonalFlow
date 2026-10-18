// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncPanel write-back features (Story 9-3)
 * Covers: toggle, conflict policy, queue stats, process/retry actions
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppleContactsSyncPanel } from '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel';

// Shared authorized status response
const authorizedStatus = {
  success: true,
  data: {
    connected: true,
    available: true,
    permission: 'authorized',
    lastSync: '2026-03-01T12:00:00Z',
  },
};

const emptySyncStates = { success: true, data: [] };

const queueStatsData = {
  pending: 3,
  processing: 1,
  completed: 12,
  failed: 2,
  total: 18,
};

function mockInvokeWith(responses: Record<string, unknown>) {
  const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
  invoke.mockImplementation(async (channel: string) => {
    if (channel in responses) {
      return responses[channel];
    }
    return { success: true, data: {} };
  });
}

function mockAuthorizedWithWriteBack(overrides: Record<string, unknown> = {}) {
  mockInvokeWith({
    'macContacts:getStatus': authorizedStatus,
    'macContacts:getSyncStates': emptySyncStates,
    'macContacts:getWriteBackStatus': {
      success: true,
      data: queueStatsData,
    },
    'kg:settings:get': { success: true, data: undefined },
    ...overrides,
  });
}

describe('AppleContactsSyncPanel — Write-Back (Story 9-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure window.kg.duplicate exists for post-import dedup detection
    if (typeof window !== 'undefined' && window.kg) {
      (window.kg as any).duplicate = {
        findAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { total_groups: 0 } }),
      };
    }
  });

  describe('Visibility', () => {
    it('should show write-back section when permission is authorized', async () => {
      mockAuthorizedWithWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Bidirectional Sync')).toBeTruthy();
      });
    });

    it('should hide write-back section when permission is not authorized', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: {
            connected: false,
            available: true,
            permission: 'denied',
          },
        },
        'macContacts:getSyncStates': emptySyncStates,
        'macContacts:getWriteBackStatus': { success: true, data: null },
        'kg:settings:get': { success: true, data: undefined },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Access Denied')).toBeTruthy();
      });

      expect(screen.queryByText('Bidirectional Sync')).toBeNull();
    });

    it('should hide write-back section when permission is notDetermined', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: {
            connected: false,
            available: true,
            permission: 'notDetermined',
            canRequest: true,
          },
        },
        'macContacts:getSyncStates': emptySyncStates,
        'macContacts:getWriteBackStatus': { success: true, data: null },
        'kg:settings:get': { success: true, data: undefined },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Permission Required')).toBeTruthy();
      });

      expect(screen.queryByText('Bidirectional Sync')).toBeNull();
    });
  });

  describe('Write-Back Toggle', () => {
    it('should render toggle switch with aria-checked=false by default', async () => {
      mockAuthorizedWithWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(document.getElementById('writeBackToggle')!).toBeTruthy();
      });

      const toggle = document.getElementById('writeBackToggle')!;
      expect(toggle.getAttribute('aria-checked')).toBe('false');
    });

    it('should load saved write-back enabled state', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.conflictResolutionPolicy'
            ) {
              return { success: true, data: { value: 'prefer_apple' } };
            }
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        const toggle = document.getElementById('writeBackToggle')!;
        expect(toggle.getAttribute('aria-checked')).toBe('true');
      });
    });

    it('should call settings update when toggling write-back on', async () => {
      mockAuthorizedWithWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(document.getElementById('writeBackToggle')!).toBeTruthy();
      });

      fireEvent.click(document.getElementById('writeBackToggle')!);

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.writeBackEnabled',
          value: true,
        });
      });
    });

    it('should call settings update when toggling write-back off', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'kg:settings:update') return { success: true };
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(
          document
            .getElementById('writeBackToggle')!
            .getAttribute('aria-checked')
        ).toBe('true');
      });

      fireEvent.click(document.getElementById('writeBackToggle')!);

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.writeBackEnabled',
          value: false,
        });
      });
    });
  });

  describe('Conflict Policy Dropdown', () => {
    function renderWithWriteBackEnabled() {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.conflictResolutionPolicy'
            ) {
              return { success: true, data: { value: 'always_ask' } };
            }
          }
          if (channel === 'kg:settings:update') return { success: true };
          return { success: true, data: {} };
        }
      );
    }

    it('should show conflict policy dropdown when write-back is enabled', async () => {
      renderWithWriteBackEnabled();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(
          screen.getByLabelText('Default conflict resolution')
        ).toBeTruthy();
      });

      const select = screen.getByLabelText(
        'Default conflict resolution'
      ) as HTMLSelectElement;
      expect(select.tagName).toBe('SELECT');
    });

    it('should hide conflict policy dropdown when write-back is disabled', async () => {
      mockAuthorizedWithWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(document.getElementById('writeBackToggle')!).toBeTruthy();
      });

      // Write-back is off by default — dropdown should not be visible
      expect(screen.queryByLabelText('Default conflict resolution')).toBeNull();
    });

    it('should call settings update when policy changes to prefer_apple', async () => {
      renderWithWriteBackEnabled();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(
          screen.getByLabelText('Default conflict resolution')
        ).toBeTruthy();
      });

      const select = screen.getByLabelText('Default conflict resolution');
      fireEvent.change(select, { target: { value: 'prefer_apple' } });

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.conflictResolutionPolicy',
          value: 'prefer_apple',
        });
      });
    });

    it('should call settings update when policy changes to prefer_personalflow', async () => {
      renderWithWriteBackEnabled();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(
          screen.getByLabelText('Default conflict resolution')
        ).toBeTruthy();
      });

      const select = screen.getByLabelText('Default conflict resolution');
      fireEvent.change(select, { target: { value: 'prefer_personalflow' } });

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
          key: 'macContacts.conflictResolutionPolicy',
          value: 'prefer_personalflow',
        });
      });
    });

    it('should display all three policy options', async () => {
      renderWithWriteBackEnabled();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(
          screen.getByLabelText('Default conflict resolution')
        ).toBeTruthy();
      });

      const select = screen.getByLabelText(
        'Default conflict resolution'
      ) as HTMLSelectElement;
      const options = Array.from(select.querySelectorAll('option'));
      expect(options).toHaveLength(3);

      const values = options.map((o) => o.value);
      expect(values).toContain('always_ask');
      expect(values).toContain('prefer_personalflow');
      expect(values).toContain('prefer_apple');
    });
  });

  describe('Queue Stats Display', () => {
    it('should display queue stats when write-back is enabled and stats available', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.conflictResolutionPolicy'
            ) {
              return { success: true, data: { value: 'always_ask' } };
            }
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Write-Back Queue')).toBeTruthy();
      });

      // Verify counts are rendered
      expect(screen.getByText('3')).toBeTruthy(); // pending
      expect(screen.getByText('12')).toBeTruthy(); // completed
      expect(screen.getByText('2')).toBeTruthy(); // failed
      expect(screen.getByText('18')).toBeTruthy(); // total
    });

    it('should display queue stat labels', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Pending')).toBeTruthy();
        expect(screen.getByText('Completed')).toBeTruthy();
        expect(screen.getByText('Failed')).toBeTruthy();
        expect(screen.getByText('Total')).toBeTruthy();
      });
    });
  });

  describe('Process Queue Button', () => {
    function renderWithEnabledWriteBack() {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'macContacts:processWriteBackQueue') {
            return {
              success: true,
              data: { processed: 3, succeeded: 3, failed: 0 },
            };
          }
          return { success: true, data: {} };
        }
      );
    }

    it('should show Process Queue Now button when write-back is enabled', async () => {
      renderWithEnabledWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Process Queue Now')).toBeTruthy();
      });
    });

    it('should call processWriteBackQueue IPC when Process Queue clicked', async () => {
      renderWithEnabledWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Process Queue Now')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Process Queue Now'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'macContacts:processWriteBackQueue',
          {}
        );
      });
    });

    it('should reload write-back status after processing', async () => {
      renderWithEnabledWriteBack();

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Process Queue Now')).toBeTruthy();
      });

      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockClear();

      // Re-apply mock so it still works after clear
      renderWithEnabledWriteBack();

      fireEvent.click(screen.getByText('Process Queue Now'));

      await waitFor(() => {
        // After processing, it should re-fetch write-back status
        const calls = (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls;
        const channels = calls.map((c: unknown[]) => c[0]);
        expect(channels).toContain('macContacts:processWriteBackQueue');
        expect(channels).toContain('macContacts:getWriteBackStatus');
      });
    });
  });

  describe('Retry Failed Button', () => {
    it('should show Retry Failed button when there are failed items', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: { ...queueStatsData, failed: 5 } };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'macContacts:retryFailedWriteBacks') {
            return {
              success: true,
              data: { processed: 5, succeeded: 5, failed: 0 },
            };
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Retry Failed')).toBeTruthy();
      });
    });

    it('should hide Retry Failed button when there are no failed items', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: { ...queueStatsData, failed: 0 } };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Process Queue Now')).toBeTruthy();
      });

      expect(screen.queryByText('Retry Failed')).toBeNull();
    });

    it('should call retryFailedWriteBacks IPC when Retry Failed clicked', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: { ...queueStatsData, failed: 3 } };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'macContacts:retryFailedWriteBacks') {
            return {
              success: true,
              data: { processed: 3, succeeded: 3, failed: 0 },
            };
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Retry Failed')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Retry Failed'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'macContacts:retryFailedWriteBacks',
          {}
        );
      });
    });

    it('should reload write-back status after retrying failed items', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: { ...queueStatsData, failed: 2 } };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'macContacts:retryFailedWriteBacks') {
            return {
              success: true,
              data: { processed: 2, succeeded: 2, failed: 0 },
            };
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Retry Failed')).toBeTruthy();
      });

      invoke.mockClear();
      // Re-apply mock after clear
      invoke.mockImplementation(async (channel: string) => {
        if (channel === 'macContacts:retryFailedWriteBacks') {
          return {
            success: true,
            data: { processed: 2, succeeded: 2, failed: 0 },
          };
        }
        if (channel === 'macContacts:getWriteBackStatus') {
          return { success: true, data: { ...queueStatsData, failed: 0 } };
        }
        return { success: true, data: {} };
      });

      fireEvent.click(screen.getByText('Retry Failed'));

      await waitFor(() => {
        const calls = invoke.mock.calls;
        const channels = calls.map((c: unknown[]) => c[0]);
        expect(channels).toContain('macContacts:retryFailedWriteBacks');
        expect(channels).toContain('macContacts:getWriteBackStatus');
      });
    });
  });

  describe('Error handling', () => {
    it('should display error when write-back toggle fails', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(async (channel: string) => {
        if (channel === 'macContacts:getStatus') return authorizedStatus;
        if (channel === 'macContacts:getSyncStates') return emptySyncStates;
        if (channel === 'macContacts:getWriteBackStatus') {
          return { success: true, data: null };
        }
        if (channel === 'kg:settings:get')
          return { success: true, data: undefined };
        if (channel === 'kg:settings:update') {
          return { success: false, error: 'Settings update failed' };
        }
        return { success: true, data: {} };
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(document.getElementById('writeBackToggle')!).toBeTruthy();
      });

      fireEvent.click(document.getElementById('writeBackToggle')!);

      await waitFor(() => {
        expect(screen.getByText('Settings update failed')).toBeTruthy();
      });
    });

    it('should display error when process queue fails', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(
        async (channel: string, args?: Record<string, unknown>) => {
          if (channel === 'macContacts:getStatus') return authorizedStatus;
          if (channel === 'macContacts:getSyncStates') return emptySyncStates;
          if (channel === 'macContacts:getWriteBackStatus') {
            return { success: true, data: queueStatsData };
          }
          if (channel === 'kg:settings:get') {
            if (
              args &&
              (args as Record<string, string>).key ===
                'macContacts.writeBackEnabled'
            ) {
              return { success: true, data: { value: true } };
            }
          }
          if (channel === 'macContacts:processWriteBackQueue') {
            throw new Error('Queue processing failed');
          }
          return { success: true, data: {} };
        }
      );

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Process Queue Now')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Process Queue Now'));

      await waitFor(() => {
        expect(screen.getByText('Queue processing failed')).toBeTruthy();
      });
    });
  });
});

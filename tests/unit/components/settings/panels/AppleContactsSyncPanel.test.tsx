// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncPanel (Story 9-1, Task 8)
 * Tests permission states, import flow, summary display, and non-macOS hiding
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppleContactsSyncPanel } from '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel';

describe('AppleContactsSyncPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Ensure window.kg.duplicate exists for post-import dedup detection
    if (typeof window !== 'undefined' && window.kg) {
      (window.kg as any).duplicate = {
        findAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { total_groups: 2 } }),
        getGroups: vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { groups: [], total_count: 0 },
          }),
      };
    }
  });

  function mockInvokeWith(responses: Record<string, any>) {
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(async (channel: string) => {
      if (channel in responses) {
        return responses[channel];
      }
      return { success: true, data: {} };
    });
  }

  describe('Loading state', () => {
    it('should show skeleton while loading status', () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockReturnValue(new Promise(() => {}));
      render(<AppleContactsSyncPanel />);

      expect(screen.queryByText('Apple Contacts')).toBeNull();
    });
  });

  describe('Non-macOS (AC6)', () => {
    it('should render nothing when not available', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: false, available: false },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      const { container } = render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(container.innerHTML).toBe('');
      });
    });
  });

  describe('Permission: notDetermined (AC2)', () => {
    beforeEach(() => {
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
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:requestPermission': {
          success: true,
          data: { status: 'authorized' },
        },
      });
    });

    it('should show permission request UI', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Permission Required')).toBeTruthy();
      });

      expect(screen.getByText('Grant Access')).toBeTruthy();
    });

    it('should call requestPermission when button clicked', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Grant Access')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Grant Access'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'macContacts:requestPermission',
          {}
        );
      });
    });
  });

  describe('Permission: denied (AC5)', () => {
    beforeEach(() => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: false, available: true, permission: 'denied' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });
    });

    it('should show denied UI with System Settings button', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Access Denied')).toBeTruthy();
      });

      expect(screen.getByText('Open System Settings')).toBeTruthy();
    });

    it('should open System Settings when button clicked', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Open System Settings')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Open System Settings'));

      expect(window.kg.invoke).toHaveBeenCalledWith('system:openExternal', {
        url: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts',
      });
    });
  });

  describe('Permission: authorized — Import flow (AC1, AC3, AC4)', () => {
    beforeEach(() => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: {
            connected: true,
            available: true,
            permission: 'authorized',
            lastSync: '2026-03-01T12:00:00Z',
          },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:import': {
          success: true,
          data: {
            total_processed: 42,
            created: 35,
            updated: 5,
            conflicts: 2,
            errors: 0,
            processing_time_ms: 1234,
          },
        },
      });
    });

    it('should show import button when authorized', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });
    });

    it('should show connection status when authorized', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Connection Status')).toBeTruthy();
        expect(screen.getByText('Connected')).toBeTruthy();
      });
    });

    it('should show import summary after successful import', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(
        () => {
          expect(screen.getByText('Import Complete')).toBeTruthy();
          expect(screen.getByText('35')).toBeTruthy();
          expect(screen.getByText('5')).toBeTruthy();
          expect(screen.getByText('2')).toBeTruthy();
          // Error bucket is hidden when errors === 0 (Story 9-5)
        },
        { timeout: 3000 }
      );
    });

    it('should show conflict count when conflicts > 0', async () => {
      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(() => {
        // 2 conflicts were returned in mock data
        expect(screen.getByText('2')).toBeTruthy();
      });
    });
  });

  describe('Error handling', () => {
    it('should display error when status fetch fails', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: false,
          error: 'Bridge not available',
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Bridge not available')).toBeTruthy();
      });
    });

    it('should display error when import fails', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:import': { success: false, error: 'Permission revoked' },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      // Confirm the import
      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(() => {
        expect(screen.getByText('Permission revoked')).toBeTruthy();
      });
    });

    it('should allow dismissing errors', async () => {
      mockInvokeWith({
        'macContacts:getStatus': { success: false, error: 'Some error' },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Some error')).toBeTruthy();
      });

      fireEvent.click(screen.getByLabelText('Dismiss'));

      await waitFor(() => {
        expect(screen.queryByText('Some error')).toBeNull();
      });
    });
  });
});

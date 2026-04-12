// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for Full Sync capability in AppleContactsSyncPanel (Story 9-7)
 * Covers: syncAll handler, button visibility, loading state, summary display, error handling
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppleContactsSyncPanel } from '../../../../../src/renderer/src/components/settings/panels/AppleContactsSyncPanel';

const SYNC_STATES = [
  {
    id: 'state-1',
    contactId: 'contact-1',
    contactName: 'Alice Smith',
    appleIdentifier: 'apple-id-1',
    lastSynced: '2026-03-01T12:00:00Z',
    syncStatus: 'synced',
    syncDirection: 'from_apple',
    metadata: {},
  },
];

describe('AppleContactsSyncPanel — Full Sync (Story 9-7)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof window !== 'undefined' && window.kg) {
      (window.kg as any).duplicate = {
        findAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { total_groups: 0 } }),
        getGroups: vi.fn().mockResolvedValue({
          success: true,
          data: { groups: [], total_count: 0 },
        }),
      };
    }
  });

  function mockInvokeWith(responses: Record<string, any>) {
    const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
    invoke.mockImplementation(async (channel: string) => {
      if (channel in responses) return responses[channel];
      return { success: true, data: {} };
    });
  }

  describe('AC1: Sync All button visibility', () => {
    it('shows "Re-import Now" button when authorized and sync states exist', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Re-import Now')).toBeTruthy();
      });
    });

    it('does NOT show "Re-import Now" button when syncStates is empty (first-import state)', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        // First-import button should be present
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      // Full sync button must NOT be present
      expect(screen.queryByTestId('sync-all-button')).toBeNull();
    });

    it('does NOT show "Re-import Now" button when permission is not authorized', async () => {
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
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Grant Access')).toBeTruthy();
      });

      expect(screen.queryByTestId('sync-all-button')).toBeNull();
    });
  });

  describe('AC2: Button calls macContacts:sync with correct params', () => {
    it('calls macContacts:sync with direction from_apple and auto_deduplicate', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
        'macContacts:sync': {
          success: true,
          data: {
            total_processed: 10,
            created: 3,
            updated: 7,
            conflicts: 0,
            errors: 0,
          },
        },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('macContacts:sync', {
          direction: 'from_apple',
          auto_deduplicate: true,
        });
      });
    });
  });

  describe('AC3: Loading state', () => {
    it('disables button and shows loading text while syncing', async () => {
      let resolveSync!: (v: any) => void;
      const syncPromise = new Promise((res) => {
        resolveSync = res;
      });

      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(async (channel: string) => {
        if (channel === 'macContacts:getStatus')
          return {
            success: true,
            data: {
              connected: true,
              available: true,
              permission: 'authorized',
            },
          };
        if (channel === 'macContacts:getSyncStates')
          return { success: true, data: SYNC_STATES };
        if (channel === 'macContacts:sync') return syncPromise;
        return { success: true, data: {} };
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        const btn = screen.getByTestId('sync-all-button');
        expect(btn).toBeDisabled();
        expect(btn.textContent).toBe('Importing…');
      });

      // Resolve to clean up
      resolveSync({
        success: true,
        data: {
          total_processed: 0,
          created: 0,
          updated: 0,
          conflicts: 0,
          errors: 0,
        },
      });
    });
  });

  describe('AC4: Summary displayed after sync', () => {
    it('shows import summary with created/updated/needsReview counts after sync', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
        'macContacts:sync': {
          success: true,
          data: {
            total_processed: 20,
            created: 8,
            updated: 10,
            conflicts: 2,
            errors: 0,
            processing_time_ms: 500,
          },
        },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        expect(screen.getByText('Import Complete')).toBeTruthy();
        expect(screen.getByText('8')).toBeTruthy(); // created
        expect(screen.getByText('10')).toBeTruthy(); // updated
        expect(screen.getByText('2')).toBeTruthy(); // conflicts
      });
    });
  });

  describe('AC5: Error handling', () => {
    it('shows error message and re-enables button when sync fails', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
        'macContacts:sync': {
          success: false,
          error: 'Contacts permission was revoked',
        },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        expect(
          screen.getByText('Contacts permission was revoked')
        ).toBeTruthy();
      });

      // Button should be re-enabled
      expect(screen.getByTestId('sync-all-button')).not.toBeDisabled();
    });

    it('shows fallback error message when sync throws', async () => {
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(async (channel: string) => {
        if (channel === 'macContacts:getStatus')
          return {
            success: true,
            data: {
              connected: true,
              available: true,
              permission: 'authorized',
            },
          };
        if (channel === 'macContacts:getSyncStates')
          return { success: true, data: SYNC_STATES };
        if (channel === 'macContacts:sync') throw new Error('Network error');
        return { success: true, data: {} };
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        expect(screen.getByText('Network error')).toBeTruthy();
      });
    });
  });

  describe('AC6: Last sync time updated after sync', () => {
    it('persists lastImportAt and lastImportStats settings on success', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: SYNC_STATES },
        'macContacts:sync': {
          success: true,
          data: {
            total_processed: 5,
            created: 2,
            updated: 3,
            conflicts: 0,
            errors: 0,
          },
        },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      await waitFor(() => {
        expect(screen.getByText('Import Complete')).toBeTruthy();
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('kg:settings:update', {
        key: 'macContacts.lastImportAt',
        value: expect.any(String),
      });
      // Assert lastImportAt is a valid ISO timestamp
      const invokeMock = window.kg.invoke as ReturnType<typeof vi.fn>;
      const lastImportAtCall = invokeMock.mock.calls.find(
        (call) =>
          call[0] === 'kg:settings:update' &&
          call[1]?.key === 'macContacts.lastImportAt'
      );
      expect(lastImportAtCall).toBeDefined();
      expect(
        Number.isNaN(Date.parse(lastImportAtCall![1].value as string))
      ).toBe(false);

      // Assert lastImportStats payload shape — guards against field renames
      const lastImportStatsCall = invokeMock.mock.calls.find(
        (call) =>
          call[0] === 'kg:settings:update' &&
          call[1]?.key === 'macContacts.lastImportStats'
      );
      expect(lastImportStatsCall).toBeDefined();
      const statsPayload = JSON.parse(
        lastImportStatsCall![1].value as string
      ) as {
        created: number;
        updated: number;
        conflicts: number;
        errors: number;
      };
      expect(statsPayload).toEqual({
        created: 2,
        updated: 3,
        conflicts: 0,
        errors: 0,
      });
    });
  });

  describe('persistImportStats failure is non-blocking', () => {
    it('still shows summary when persistImportStats throws', async () => {
      let settingsCallCount = 0;
      const invoke = window.kg.invoke as ReturnType<typeof vi.fn>;
      invoke.mockImplementation(async (channel: string) => {
        if (channel === 'macContacts:getStatus')
          return {
            success: true,
            data: {
              connected: true,
              available: true,
              permission: 'authorized',
            },
          };
        if (channel === 'macContacts:getSyncStates')
          return { success: true, data: SYNC_STATES };
        if (channel === 'macContacts:sync')
          return {
            success: true,
            data: {
              total_processed: 5,
              created: 2,
              updated: 3,
              conflicts: 0,
              errors: 0,
            },
          };
        if (channel === 'kg:settings:update') {
          settingsCallCount++;
          throw new Error('Settings write failed');
        }
        return { success: true, data: {} };
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByTestId('sync-all-button')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('sync-all-button'));

      // Summary should still display despite settings failure
      await waitFor(() => {
        expect(screen.getByText('Import Complete')).toBeTruthy();
      });

      // Settings update was attempted
      expect(settingsCallCount).toBeGreaterThan(0);
    });
  });

  describe('AC8: No regression on first-import flow', () => {
    it('first-import button still works when syncStates is empty', async () => {
      mockInvokeWith({
        'macContacts:getStatus': {
          success: true,
          data: { connected: true, available: true, permission: 'authorized' },
        },
        'macContacts:getSyncStates': { success: true, data: [] },
        'macContacts:import': {
          success: true,
          data: {
            total_processed: 5,
            created: 5,
            updated: 0,
            conflicts: 0,
            errors: 0,
          },
        },
      });

      render(<AppleContactsSyncPanel />);

      await waitFor(() => {
        expect(screen.getByText('Import from Apple Contacts')).toBeTruthy();
      });

      fireEvent.click(screen.getByText('Import from Apple Contacts'));

      await waitFor(() => {
        expect(screen.getByText('Start Import')).toBeTruthy();
      });
      fireEvent.click(screen.getByText('Start Import'));

      await waitFor(() => {
        expect(screen.getByText('Import Complete')).toBeTruthy();
      });

      expect(window.kg.invoke).toHaveBeenCalledWith(
        'macContacts:import',
        expect.objectContaining({ direction: 'from_apple' })
      );
    });
  });
});

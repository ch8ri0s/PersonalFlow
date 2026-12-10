// @vitest-environment happy-dom
/**
 * Import history tab counts stay right on every tab.
 *
 * get-history filters by status on the server, so the counts cannot be
 * derived from the active tab's rows (the Completed tab would show
 * "Failed (0)"). Each tab label must count that tab's own sessions.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ImportHistory } from '../../../../src/renderer/src/components/BulkImport/ImportHistory';

const sessions = [
  { id: 's1', filename: 'a.csv', status: 'completed' },
  { id: 's2', filename: 'b.csv', status: 'completed' },
  { id: 's3', filename: 'c.csv', status: 'failed' },
].map((s) => ({
  ...s,
  totalRows: 10,
  processedRows: 10,
  successfulRows: 10,
  failedRows: 0,
  createdAt: '2026-12-01T00:00:00Z',
}));

describe('ImportHistory tab counts', () => {
  beforeEach(() => {
    (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
      (_channel: string, params: { status?: string }) =>
        Promise.resolve({
          success: true,
          data: {
            sessions: params?.status
              ? sessions.filter((s) => s.status === params.status)
              : sessions,
          },
        })
    );
  });

  const labels = () => [
    screen.getByTestId('import-history-filter-all').textContent,
    screen.getByTestId('import-history-filter-completed').textContent,
    screen.getByTestId('import-history-filter-failed').textContent,
  ];

  it('shows All (3) / Completed (2) / Failed (1) on every tab', async () => {
    render(<ImportHistory onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByTestId('import-history-filter-all')).toBeDefined()
    );

    for (const tab of ['completed', 'failed', 'all']) {
      fireEvent.click(screen.getByTestId(`import-history-filter-${tab}`));
      expect(labels()).toEqual(['All (3)', 'Completed (2)', 'Failed (1)']);
    }
  });
});

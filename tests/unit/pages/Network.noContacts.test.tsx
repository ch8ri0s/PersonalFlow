// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.8 — `/network` with no contact: the graph host hands the graph the
 * `empty-choices` ways in for its `'generic'` shell; Create a contact opens
 * the global add modal and Import a file goes to `/import-contacts`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView',
  () => ({
    // Stands in for the graph's `'generic'` decision: render the slot.
    KnowledgeGraphView: ({
      noContactsContent,
    }: {
      noContactsContent?: React.ReactNode;
    }) => <div data-testid="graph">{noContactsContent}</div>,
  })
);
const navigateClassic = vi.hoisted(() => vi.fn());
vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/useGraphShellNavigation',
  () => ({ useGraphShellNavigation: () => navigateClassic })
);
vi.mock('../../../src/renderer/src/utils/platform', () => ({
  isMac: () => false,
}));

import { NetworkGraphContainer } from '../../../src/renderer/src/pages/Network/NetworkGraphContainer';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

function renderContainer() {
  render(
    <MemoryRouter initialEntries={['/network']}>
      <NetworkGraphContainer />
    </MemoryRouter>
  );
}

describe('NetworkGraphContainer — no contacts (Story 90.8)', () => {
  beforeEach(() => {
    navigateClassic.mockClear();
    useUIStore.getState().setShowGlobalAddModal(false);
  });

  it('passes the ways in to the graph: 2 rows off macOS', () => {
    renderContainer();

    expect(
      screen.getByRole('list', { name: 'No contacts yet' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('Create a contact opens the global add modal', async () => {
    renderContainer();

    await userEvent.click(
      screen.getByRole('button', { name: 'Create a contact' })
    );

    expect(useUIStore.getState().showGlobalAddModal).toBe(true);
  });

  it('Import a file navigates to /import-contacts', async () => {
    renderContainer();

    await userEvent.click(
      screen.getByRole('button', { name: 'Import a file' })
    );

    expect(navigateClassic).toHaveBeenCalledWith('/import-contacts');
  });
});

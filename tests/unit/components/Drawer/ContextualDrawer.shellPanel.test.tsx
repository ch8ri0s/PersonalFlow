// SPDX-License-Identifier: EUPL-1.2
/**
 * ContextualDrawer is a shell side panel (Story 86.10): both its loading and
 * its loaded root carry `data-shell-panel`, so the graph's Escape handler (a
 * `window` capture listener) yields to an Escape pressed inside the drawer.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';

const { mockEntityGet } = vi.hoisted(() => ({ mockEntityGet: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: { get: (...a: unknown[]) => mockEntityGet(...a) },
}));
vi.mock(
  '../../../../src/renderer/src/components/Drawer/DrawerEntityDetails',
  () => ({
    DrawerEntityDetails: () => <div />,
  })
);
vi.mock(
  '../../../../src/renderer/src/components/Drawer/DrawerEntityNotes',
  () => ({
    DrawerEntityNotes: () => <div />,
  })
);
vi.mock(
  '../../../../src/renderer/src/components/Drawer/DrawerEntityActivity',
  () => ({
    DrawerEntityActivity: () => <div />,
  })
);
vi.mock(
  '../../../../src/renderer/src/components/Drawer/DrawerEntityAI',
  () => ({
    DrawerEntityAI: () => <div />,
  })
);

import { ContextualDrawer } from '../../../../src/renderer/src/components/Drawer/ContextualDrawer';
import { useGraphEscape } from '../../../../src/renderer/src/components/RelationshipGraph/useGraphEscape';

describe('ContextualDrawer — shell panel marker (Story 86.10)', () => {
  it('marks the loading root', () => {
    render(
      <ContextualDrawer
        entityId={null}
        entityType="contact"
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('contextual-drawer-loading')).toHaveAttribute(
      'data-shell-panel'
    );
  });

  it('marks the loaded root, and the graph yields to an Escape inside it', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: { id: 'c-1', firstName: 'Nora', lastName: 'Vale' },
    });
    const clears = {
      clearIsolation: vi.fn(() => true),
      clearFocus: vi.fn(() => true),
      closeNodeDetail: vi.fn(() => true),
    };
    renderHook(() => useGraphEscape(clears));
    render(
      <ContextualDrawer entityId="c-1" entityType="contact" onClose={vi.fn()} />
    );

    const drawer = await screen.findByTestId('contextual-drawer');
    expect(drawer).toHaveAttribute('data-shell-panel');

    fireEvent.keyDown(screen.getByTestId('contextual-drawer-close'), {
      key: 'Escape',
      bubbles: true,
    });
    expect(clears.clearFocus).not.toHaveBeenCalled();
    expect(clears.clearIsolation).not.toHaveBeenCalled();
    expect(clears.closeNodeDetail).not.toHaveBeenCalled();
  });
});

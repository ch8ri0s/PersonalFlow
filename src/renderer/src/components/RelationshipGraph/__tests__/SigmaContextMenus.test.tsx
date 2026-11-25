// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * `SigmaContextMenus` (DW-331): renders the entity menu and the inferred-edge
 * menu from the canvas's state, and routes each item to the right handler.
 */

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  SigmaContextMenus,
  type SigmaContextMenusProps,
} from '../SigmaContextMenus';

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => key }),
}));

const ENTITY_MENU = {
  x: 10,
  y: 10,
  entity: { label: 'Nora Vale', entityType: 'Contact', entityId: 'contact-1' },
};

const EDGE_MENU = {
  x: 20,
  y: 20,
  ref: {
    key: 'inferred:a:b',
    source: 'a',
    target: 'b',
    evidence: 'Met at 3 shared meetings',
    confidence: 0.8,
  },
};

function renderMenus(overrides: Partial<SigmaContextMenusProps> = {}) {
  const props: SigmaContextMenusProps = {
    entityMenu: null,
    onEntityMenuClose: vi.fn(),
    onViewDetails: vi.fn(),
    onNavigate: undefined,
    edgeMenu: null,
    onEdgeMenuClose: vi.fn(),
    onEdgeConfirm: vi.fn(),
    onEdgeDismiss: vi.fn(),
    getFocusFallback: () => null,
    ...overrides,
  };
  const view = render(<SigmaContextMenus {...props} />);
  return { ...view, props };
}

describe('SigmaContextMenus', () => {
  it('renders nothing while both menus are closed', () => {
    const { container } = renderMenus();
    expect(container.innerHTML).toBe('');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('entity menu: "View details" calls onViewDetails', async () => {
    const { props } = renderMenus({ entityMenu: ENTITY_MENU });
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'contextMenu.viewDetails' })
    );
    expect(props.onViewDetails).toHaveBeenCalledTimes(1);
    expect(props.onEdgeConfirm).not.toHaveBeenCalled();
  });

  it('edge menu: shows the evidence, Confirm calls onEdgeConfirm', async () => {
    const { props } = renderMenus({ edgeMenu: EDGE_MENU });
    expect(screen.getByText('Met at 3 shared meetings')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'contextMenu.confirmInference' })
    );
    expect(props.onEdgeConfirm).toHaveBeenCalledTimes(1);
    expect(props.onEdgeDismiss).not.toHaveBeenCalled();
  });

  it('edge menu: Dismiss calls onEdgeDismiss', async () => {
    const { props } = renderMenus({ edgeMenu: EDGE_MENU });
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'contextMenu.dismissInference' })
    );
    expect(props.onEdgeDismiss).toHaveBeenCalledTimes(1);
    expect(props.onEdgeConfirm).not.toHaveBeenCalled();
  });
});

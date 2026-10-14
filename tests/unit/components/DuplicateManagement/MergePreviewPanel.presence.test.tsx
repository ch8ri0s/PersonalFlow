// SPDX-License-Identifier: EUPL-1.2
/**
 * MergePreviewPanel is shown whenever mounted, so it counts as one open modal
 * while mounted (Story 86.2).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MergePreviewPanel } from '../../../../src/renderer/src/components/DuplicateManagement/MergePreviewPanel';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import type { Entity } from '../../../../src/types/kg/entity.types';

const makeEntity = (id: string, name: string): Entity =>
  ({
    id,
    type: 'contact',
    name,
    properties: { first_name: name },
    confidence: 1,
    is_current: 1,
  }) as Entity;

const renderPanel = () => (
  <MergePreviewPanel
    primaryEntity={makeEntity('contact-a', 'Ada')}
    duplicateEntity={makeEntity('contact-b', 'Augusta')}
    fieldSelections={{}}
    onConfirm={vi.fn()}
    onCancel={vi.fn()}
  />
);

describe('MergePreviewPanel — modal presence', () => {
  beforeEach(() => {
    useUIStore.setState({ modalCount: 0, layerCount: 0 });
  });

  it('counts while mounted, never double-counts, and releases on unmount', () => {
    const { rerender, unmount } = render(renderPanel());
    expect(screen.getByTestId('merge-preview-overlay')).toBeInTheDocument();
    expect(useUIStore.getState().modalCount).toBe(1);

    rerender(renderPanel());
    expect(useUIStore.getState().modalCount).toBe(1);

    unmount();
    expect(useUIStore.getState().modalCount).toBe(0);
  });
});

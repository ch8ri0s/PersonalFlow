// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.5 — one create per submit in Graph mode.
 *
 * `GraphLayout`'s post-create callback used to create the contact a second
 * time through `dataService` after the form had already created it. It is
 * now close-only, like the Classic shell's; the graph canvas refreshes itself
 * from `kg:change`. The shared `shellStubs` ContactModal runs the form's own
 * create (`shellFormCreate`) then fires the callback; `dataService` is the
 * stub a layout-side create used to land in, and `kgCreateCalls` sees every
 * other create path (`window.kg.entity.create`, the contact workflow and
 * streamlined-create clients).
 */
import { shellFormCreate, kgCreateCalls } from './helpers/shellStubs';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

import { GraphLayout } from '../../../../src/renderer/src/graph-mode/GraphLayout';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { dataService } from '../../../../src/renderer/src/services/UnifiedDataService';

describe('GraphLayout global contact-create callback (Story 86.5)', () => {
  beforeEach(() => {
    shellFormCreate.mockClear();
    vi.mocked(dataService.query).mockReset();
    useUIStore.setState({
      viewMode: 'graph',
      showGlobalAddModal: true,
      showGlobalAddCompanyModal: false,
      aiAssistantOpen: false,
    });
  });

  it('creates once, through the form, and only closes the modal', async () => {
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <GraphLayout />
      </MemoryRouter>
    );

    const submit = await screen.findByTestId('mock-contact-modal-submit');
    const createsBefore = kgCreateCalls();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(useUIStore.getState().showGlobalAddModal).toBe(false);
    });
    expect(screen.getByTestId('mock-contact-modal')).toHaveAttribute(
      'data-open',
      'false'
    );
    expect(shellFormCreate).toHaveBeenCalledTimes(1);
    expect(dataService.query).not.toHaveBeenCalled();
    expect(kgCreateCalls()).toEqual(createsBefore);
  });
});

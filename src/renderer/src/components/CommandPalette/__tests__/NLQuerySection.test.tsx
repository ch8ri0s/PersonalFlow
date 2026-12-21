// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 91.5 — the palette's plain-language section: on `noProvider` it shows
 * the local AI status sentence for the current state with the setup link
 * (none for `below_memory_floor`), the generic sentence while the status is
 * unknown or `ready`, and the "too long" sentence on `tooLong`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { LocalAIStatus } from '../../../ipc/events/aiEvents';

const { getLocalAIStatus } = vi.hoisted(() => ({
  getLocalAIStatus: vi.fn(),
}));

vi.mock('../../../ipc/clients', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  aiClient: { getLocalAIStatus },
  localAIStatusEvents: { on: () => () => undefined },
}));

import { NLQuerySection } from '../CommandPaletteItems';

function makeStatus(overrides: Partial<LocalAIStatus> = {}): LocalAIStatus {
  return {
    state: 'ready',
    model: 'qwen3.5:4b-q4_K_M',
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

const GENERIC =
  'Answering questions needs local AI, which is not ready yet. Contact search still works.';

async function renderSection(nlError: string, onOpenSetup = vi.fn()) {
  await act(async () => {
    render(
      <NLQuerySection
        isNlMode
        isNlQuerying={false}
        nlError={nlError}
        nlResults={[]}
        onSelectEntity={vi.fn()}
        formatLastInteraction={() => ''}
        onOpenLocalAISetup={onOpenSetup}
      />
    );
  });
  return onOpenSetup;
}

describe('NLQuerySection (Story 91.5)', () => {
  beforeEach(() => {
    getLocalAIStatus.mockReset();
  });

  it('noProvider + not_running: the state sentence and a link that opens setup', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });

    const onOpenSetup = await renderSection('noProvider');

    const notice = await screen.findByTestId('local-ai-status-notice');
    expect(notice).toHaveAttribute('data-state', 'not_running');
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set up local AI' }));
    expect(onOpenSetup).toHaveBeenCalledTimes(1);
  });

  it('noProvider + below_memory_floor: one statement, no link', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'below_memory_floor' }),
    });

    await renderSection('noProvider');

    expect(
      await screen.findByText(
        'Local AI needs more memory than this computer has.'
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Set up local AI' })
    ).not.toBeInTheDocument();
  });

  it('noProvider while the status read fails: the generic sentence, no link', async () => {
    getLocalAIStatus.mockResolvedValue({ success: false, error: 'boom' });

    await renderSection('noProvider');

    expect(screen.getByRole('status')).toHaveTextContent(GENERIC);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('noProvider while the status reads ready: the generic sentence', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });

    await renderSection('noProvider');

    expect(screen.getByText(GENERIC)).toBeInTheDocument();
  });

  it('tooLong: the "too long" sentence', async () => {
    await renderSection('tooLong');

    // A polite live region, so screen readers hear the refusal.
    expect(screen.getByRole('status')).toHaveTextContent(
      'That question is too long to answer. Please shorten it and ask again.'
    );
    expect(getLocalAIStatus).not.toHaveBeenCalled();
  });
});

/**
 * AISettingsPanel — Story 91.3: the AI tab keeps only the deduplication
 * stats; the hardware and bundled-model cards are gone.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock(
  '../../../../../src/renderer/src/components/settings/panels/DeduplicationStatsPanel',
  () => ({
    default: ({ dataTestId }: { dataTestId?: string }) => (
      <div data-testid="dedup-stats-stub" data-parent={dataTestId ?? ''} />
    ),
  })
);

import AISettingsPanel from '../../../../../src/renderer/src/components/settings/panels/AISettingsPanel';

describe('AISettingsPanel (Story 91.3)', () => {
  it('renders only the deduplication stats under the default test id', () => {
    render(<AISettingsPanel />);

    const panel = screen.getByTestId('ai-settings-panel');
    expect(panel).toContainElement(screen.getByTestId('dedup-stats-stub'));
    expect(screen.queryByTestId('ai-settings-panel-model-card')).toBeNull();
    expect(screen.queryByTestId('hardware-run-button')).toBeNull();
  });

  it('passes a custom test id to the panel and the stats', () => {
    render(<AISettingsPanel data-testid="custom-ai" />);

    expect(screen.getByTestId('custom-ai')).toBeInTheDocument();
    expect(screen.getByTestId('dedup-stats-stub')).toHaveAttribute(
      'data-parent',
      'custom-ai'
    );
  });
});

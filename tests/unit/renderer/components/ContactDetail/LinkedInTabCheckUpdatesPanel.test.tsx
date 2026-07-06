// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Component tests for `CheckUpdatesPanel` (Story 44.4 — Task 7.5).
 *
 * Story 44.3 shipped the two-field preview card (company / job_title);
 * Story 44.4 expands it to four fields (headline / location added).
 * These tests drive the panel directly with props — the state machine
 * itself is exercised via `useLinkedInTabCheckUpdates` in the
 * controller flow, so here we assert the presentation contract:
 *
 *  - one `<dl>` row per diff entry, including the new headline and
 *    location rows, labelled via the i18n field-label keys;
 *  - the "Apply selected updates" button disables when every field
 *    toggle is off and re-enables as soon as one is on (AC6);
 *  - toggling a row reports the correct `DiffField` discriminator.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { CheckUpdatesPanel } from '../../../../../src/renderer/src/components/ContactDetail/tabs/LinkedInTabCheckUpdatesPanel';
import type { LinkedInDiffEntry } from '../../../../../src/renderer/src/ipc/operations/linkedinTabOperations';
import type { DiffField } from '../../../../../src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates';

// The panel receives `t` as a prop — a key-echo stub keeps assertions
// readable without wiring the full i18n provider.
const t = ((key: string) => key) as unknown as TFunction;

const FOUR_FIELD_DIFF: LinkedInDiffEntry[] = [
  { field: 'company', stored: 'Initech', linkedin: 'Acme Corp' },
  { field: 'job_title', stored: 'Engineer', linkedin: 'VP Engineering' },
  {
    field: 'headline',
    stored: 'Helping startups scale',
    linkedin: 'VP Engineering at Acme',
  },
  { field: 'location', stored: null, linkedin: 'Lausanne, Switzerland' },
];

interface RenderOptions {
  diff?: LinkedInDiffEntry[];
  selectedFields?: Set<DiffField>;
  onToggleField?: (field: DiffField) => void;
  onApply?: () => void;
}

function renderPanel(options: RenderOptions = {}) {
  const onToggleField = options.onToggleField ?? vi.fn();
  const onApply = options.onApply ?? vi.fn();
  render(
    <CheckUpdatesPanel
      state="preview"
      diff={options.diff ?? FOUR_FIELD_DIFF}
      selectedFields={options.selectedFields ?? new Set()}
      errorMessage={null}
      diagnostic={null}
      currentUrl="https://www.linkedin.com/in/some-profile/"
      onCheck={vi.fn()}
      onToggleField={onToggleField}
      onApply={onApply}
      onDismiss={vi.fn()}
      t={t}
    />
  );
  return { onToggleField, onApply };
}

describe('CheckUpdatesPanel — Story 44.4 four-field preview rows', () => {
  it('renders one row per diff entry, including headline and location', () => {
    renderPanel();
    for (const field of [
      'company',
      'job_title',
      'headline',
      'location',
    ] as const) {
      expect(
        screen.getByTestId(`linkedin-tab-diff-row-${field}`)
      ).toBeInTheDocument();
    }
  });

  it('labels the new rows via the i18n field-label keys', () => {
    renderPanel();
    expect(
      screen.getByText('linkedinTab.checkUpdates.preview.fieldHeadline')
    ).toBeInTheDocument();
    expect(
      screen.getByText('linkedinTab.checkUpdates.preview.fieldLocation')
    ).toBeInTheDocument();
  });

  it('renders stored + LinkedIn values for the headline row and an em-dash for a null stored location', () => {
    renderPanel();
    const headlineRow = screen.getByTestId('linkedin-tab-diff-row-headline');
    expect(headlineRow).toHaveTextContent('Helping startups scale');
    expect(headlineRow).toHaveTextContent('VP Engineering at Acme');
    // Location was never stored — the "currently saved" cell renders "—".
    const locationRow = screen.getByTestId('linkedin-tab-diff-row-location');
    expect(locationRow).toHaveTextContent('—');
    expect(locationRow).toHaveTextContent('Lausanne, Switzerland');
  });

  it('reports the DiffField discriminator when a new-field toggle is clicked', () => {
    const { onToggleField } = renderPanel();
    const headlineToggle = screen
      .getByTestId('linkedin-tab-diff-row-headline')
      .querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(headlineToggle);
    expect(onToggleField).toHaveBeenCalledWith('headline');
  });
});

describe('CheckUpdatesPanel — apply button disabled state over the expanded toggle set', () => {
  it('disables Apply when every field toggle is off', () => {
    renderPanel({ selectedFields: new Set() });
    const apply = screen.getByTestId('linkedin-tab-check-updates-apply');
    expect(apply).toBeDisabled();
    expect(apply).toHaveAttribute(
      'title',
      'linkedinTab.checkUpdates.preview.applyDisabled'
    );
  });

  it('enables Apply as soon as one of the new fields is toggled on', () => {
    renderPanel({ selectedFields: new Set<DiffField>(['location']) });
    expect(
      screen.getByTestId('linkedin-tab-check-updates-apply')
    ).toBeEnabled();
  });

  it('does not fire onApply from a disabled button', () => {
    const { onApply } = renderPanel({ selectedFields: new Set() });
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-apply'));
    expect(onApply).not.toHaveBeenCalled();
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Component tests for the LinkedIn column review (Story 44.4 — Task 7.5;
 * the former `CheckUpdatesPanel`, split by Story 87.5 into
 * `CheckUpdatesTrigger` and `LinkedInColumnReview`).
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
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { TFunction } from 'i18next';
import {
  CheckUpdatesTrigger,
  LinkedInColumnReview,
} from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumnReview';
import type { LinkedInDiffEntry } from '../../../../../../src/renderer/src/ipc/operations/linkedinTabOperations';
import type { DiffField } from '../../../../../../src/renderer/src/components/ContactDetail/tabs/useLinkedInTabCheckUpdates';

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
    <LinkedInColumnReview
      diff={options.diff ?? FOUR_FIELD_DIFF}
      selectedFields={options.selectedFields ?? new Set()}
      isApplying={false}
      onToggleField={onToggleField}
      onApply={onApply}
      onDismiss={vi.fn()}
      t={t}
    />
  );
  return { onToggleField, onApply };
}

describe('LinkedInColumnReview — Story 44.4 four-field preview rows', () => {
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

describe('LinkedInColumnReview — apply button disabled state over the expanded toggle set', () => {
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

describe('CheckUpdatesTrigger — Story 87.5 states', () => {
  const PROFILE = 'https://www.linkedin.com/in/some-profile/';

  function renderTrigger(
    props: Partial<React.ComponentProps<typeof CheckUpdatesTrigger>> = {}
  ) {
    const onCheck = vi.fn();
    render(
      <CheckUpdatesTrigger
        state="idle"
        errorMessage={null}
        diagnostic={null}
        currentUrl={PROFILE}
        onCheck={onCheck}
        t={t}
        {...props}
      />
    );
    return {
      onCheck,
      button: screen.getByTestId('linkedin-tab-check-updates-button'),
    };
  }

  it.each(['preview', 'applying'] as const)(
    'while the review is open (%s) it stays focusable but is aria-disabled and inert',
    (state) => {
      const { button, onCheck } = renderTrigger({ state });
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(button);
      expect(onCheck).not.toHaveBeenCalled();
    }
  );

  it('is enabled and calls onCheck when idle', () => {
    const { button, onCheck } = renderTrigger({ state: 'idle' });
    expect(button).not.toHaveAttribute('aria-disabled');
    fireEvent.click(button);
    expect(onCheck).toHaveBeenCalledTimes(1);
  });

  it('is disabled while checking, off a profile URL, or offline', () => {
    for (const props of [
      { state: 'checking' as const },
      { currentUrl: 'https://www.linkedin.com/feed/' },
      { isOffline: true },
    ]) {
      const { button } = renderTrigger(props);
      expect(button).toBeDisabled();
      cleanup();
    }
  });

  it('shows the inline error and the selector-failure diagnostic', () => {
    renderTrigger({
      state: 'selector-failure',
      errorMessage: 'Could not read',
      diagnostic: {
        url: PROFILE,
        fieldHits: {},
        timestamp: '2026-10-27T00:00:00Z',
      } as never,
    });
    expect(
      screen.getByTestId('linkedin-tab-check-updates-error')
    ).toHaveTextContent('Could not read');
    expect(
      screen.getByTestId('linkedin-tab-check-updates-diagnostic')
    ).toHaveTextContent(PROFILE);
  });

  it('forwards its ref to the button', () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(
      <CheckUpdatesTrigger
        ref={ref}
        state="idle"
        errorMessage={null}
        diagnostic={null}
        currentUrl={PROFILE}
        onCheck={vi.fn()}
        t={t}
      />
    );
    expect(ref.current).toBe(
      screen.getByTestId('linkedin-tab-check-updates-button')
    );
  });
});

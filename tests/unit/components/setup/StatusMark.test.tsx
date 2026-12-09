/**
 * StatusMark (Story 90.7, UX-DR24): six states named from onboarding.status.*,
 * the drawn mark aria-hidden, a label replacing the state name.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  StatusMark,
  STATUS_STATES,
} from '../../../../src/renderer/src/components/setup';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

const EN_NAMES: Record<(typeof STATUS_STATES)[number], string> = {
  done: 'Done',
  inProgress: 'In progress',
  waiting: 'Waiting',
  needsAttention: 'Needs attention',
  failed: 'Failed',
  notAvailable: 'Not available',
};

const TONE: Record<(typeof STATUS_STATES)[number], string[]> = {
  done: ['bg-setup-success-bg', 'text-setup-success-fg'],
  inProgress: ['bg-setup-nav-fg', 'text-setup-content-bg'],
  waiting: [
    'border-[1.5px]',
    'border-setup-pill-border',
    'text-setup-nav-fg-muted',
  ],
  needsAttention: ['bg-setup-offline-bg', 'text-setup-offline-fg'],
  failed: ['border', 'border-setup-failed-fg', 'text-setup-failed-fg'],
  notAvailable: ['bg-setup-status-track', 'text-setup-nav-fg-muted'],
};

const ICON: Record<(typeof STATUS_STATES)[number], string> = {
  done: 'lucide-check',
  inProgress: 'lucide-loader-circle',
  waiting: 'lucide-circle',
  needsAttention: 'lucide-triangle-alert',
  failed: 'lucide-x',
  notAvailable: 'lucide-ban',
};

function drawnMark(container: HTMLElement): Element {
  const mark = container.querySelector('[data-slot="status-mark"]');
  if (!mark) throw new Error('no drawn mark');
  return mark;
}

describe('StatusMark', () => {
  it('has exactly six states', () => {
    expect([...STATUS_STATES]).toEqual(Object.keys(EN_NAMES));
  });

  it.each(STATUS_STATES)(
    '%s circle: aria-hidden mark and the state name as text',
    (state) => {
      const { container } = render(<StatusMark state={state} form="circle" />);
      expect(drawnMark(container)).toHaveAttribute('aria-hidden', 'true');
      const name = screen.getByText(EN_NAMES[state]);
      expect(name).toHaveClass('text-setup-status-label');
      expect(container).toHaveTextContent(EN_NAMES[state]);
    }
  );

  it.each(STATUS_STATES)(
    '%s chip: aria-hidden icon and visible words',
    (state) => {
      const { container } = render(<StatusMark state={state} form="chip" />);
      expect(drawnMark(container)).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText(EN_NAMES[state])).not.toHaveClass('sr-only');
      expect(container.firstElementChild).toHaveClass(
        'min-h-[24px]',
        'text-setup-status-label'
      );
    }
  );

  it.each(STATUS_STATES)(
    '%s: a given label replaces the state name',
    (state) => {
      const { container } = render(
        <StatusMark state={state} form="circle" label="512 contacts added" />
      );
      expect(container).toHaveTextContent('512 contacts added');
      expect(container).not.toHaveTextContent(EN_NAMES[state]);
    }
  );

  it.each(STATUS_STATES)(
    '%s: circle and chip carry the state tone and icon',
    (state) => {
      for (const form of ['circle', 'chip'] as const) {
        const { container, unmount } = render(
          <StatusMark state={state} form={form} />
        );
        const toned =
          form === 'chip' ? container.firstElementChild : drawnMark(container);
        expect(toned).toHaveClass(...TONE[state]);
        const icon = drawnMark(container).querySelector('svg');
        // A Waiting circle is its outline alone; its chip carries the circle icon
        if (form === 'circle' && state === 'waiting') {
          expect(icon).toBeNull();
        } else {
          expect(icon).toHaveClass(ICON[state]);
        }
        unmount();
      }
    }
  );

  it('srOnly keeps the name as visually hidden text; none renders no name', () => {
    const { container, rerender } = render(
      <StatusMark state="done" form="circle" nameVisibility="srOnly" />
    );
    expect(screen.getByText('Done')).toHaveClass('sr-only');
    rerender(<StatusMark state="done" form="circle" nameVisibility="none" />);
    expect(container.textContent).toBe('');
  });

  it('shows the step number in the In progress and Waiting circles', () => {
    const { container, rerender } = render(
      <StatusMark
        state="inProgress"
        form="circle"
        size={26}
        stepNumber={2}
        nameVisibility="none"
      />
    );
    expect(drawnMark(container)).toHaveTextContent('2');
    expect(drawnMark(container)).toHaveClass('size-[26px]');
    rerender(
      <StatusMark
        state="waiting"
        form="circle"
        size={26}
        stepNumber={3}
        nameVisibility="none"
      />
    );
    expect(drawnMark(container)).toHaveTextContent('3');
  });

  it('spins the In progress ring only under motion-safe', () => {
    const { container } = render(
      <StatusMark state="inProgress" form="circle" />
    );
    const ring = drawnMark(container).querySelector('svg');
    expect(ring?.getAttribute('class')).toContain('motion-safe:animate-spin');
    expect(ring?.getAttribute('class')).not.toMatch(/(^|\s)animate-spin/);
  });

  it('en and fr define the same onboarding.status keys', () => {
    expect(Object.keys(fr.onboarding.status).sort()).toEqual(
      Object.keys(en.onboarding.status).sort()
    );
    expect(Object.keys(en.onboarding.status).sort()).toEqual(
      [...STATUS_STATES, 'srPrefix'].sort()
    );
    expect(en.onboarding.status.srPrefix).toBe('{{state}}: ');
    // French puts a non-breaking space before the colon
    expect(fr.onboarding.status.srPrefix).toBe('{{state}}\u00a0: ');
  });
});

// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * The onboarding footer matrix (UX-DR58, Story 93.1) and its one forward
 * button (DW-583, Story 93.3).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { OnboardingFooter } from '../OnboardingFooter';

const back = () => screen.queryByTestId('onboarding-back');
const skip = () => screen.queryByTestId('onboarding-skip');
const proceed = () => screen.queryByTestId('onboarding-continue');

describe('OnboardingFooter', () => {
  describe('step 1', () => {
    it('has no Back and offers Skip while no contact is stored', () => {
      const onSkip = vi.fn();
      render(
        <OnboardingFooter
          kind="step1"
          contactCount={0}
          onSkip={onSkip}
          onContinue={vi.fn()}
        />
      );

      expect(back()).not.toBeInTheDocument();
      expect(proceed()).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(onSkip).toHaveBeenCalledTimes(1);
    });

    it('replaces Skip with a primary "Continue with {count} contacts" once a contact exists', () => {
      const onContinue = vi.fn();
      render(
        <OnboardingFooter
          kind="step1"
          contactCount={12}
          onSkip={vi.fn()}
          onContinue={onContinue}
        />
      );

      expect(skip()).not.toBeInTheDocument();
      expect(back()).not.toBeInTheDocument();
      const button = proceed()!;
      expect(button).toHaveTextContent('Continue with 12 contacts');
      expect(button).toHaveAttribute('data-variant', 'default');
      fireEvent.click(button);
      expect(onContinue).toHaveBeenCalledTimes(1);
    });

    it('uses the singular for one contact', () => {
      render(
        <OnboardingFooter
          kind="step1"
          contactCount={1}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      expect(proceed()).toHaveTextContent('Continue with 1 contact');
    });

    it('takes no focus when Continue appears', () => {
      const { rerender } = render(
        <OnboardingFooter
          kind="step1"
          contactCount={0}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      rerender(
        <OnboardingFooter
          kind="step1"
          contactCount={3}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      expect(proceed()).not.toHaveFocus();
    });

    it('holds the forward control back while the count is pending (null)', () => {
      render(
        <OnboardingFooter
          kind="step1"
          contactCount={null}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      expect(skip()).not.toBeInTheDocument();
      expect(proceed()).not.toBeInTheDocument();
      expect(back()).not.toBeInTheDocument();
    });

    it('Skip is an underlined link-style button with the 24px hit height', () => {
      render(
        <OnboardingFooter
          kind="step1"
          contactCount={0}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      const button = skip()!;
      expect(button.tagName).toBe('BUTTON');
      expect(button).toHaveAttribute('data-variant', 'link');
      expect(button.className).toContain('min-h-setup-link-min-height');
    });

    it('keeps one button element, and its focus, when Skip becomes Continue (DW-583)', () => {
      const onSkip = vi.fn();
      const onContinue = vi.fn();
      const { rerender } = render(
        <OnboardingFooter
          kind="step1"
          contactCount={0}
          onSkip={onSkip}
          onContinue={onContinue}
        />
      );
      const node = skip()!;
      node.focus();

      rerender(
        <OnboardingFooter
          kind="step1"
          contactCount={2}
          onSkip={onSkip}
          onContinue={onContinue}
        />
      );

      expect(proceed()).toBe(node);
      expect(node).toHaveFocus();
      expect(node).toHaveTextContent('Continue with 2 contacts');
      expect(node).toHaveAttribute('data-variant', 'default');
      fireEvent.click(node);
      expect(onContinue).toHaveBeenCalledTimes(1);
      expect(onSkip).not.toHaveBeenCalled();
    });
  });

  describe('step 2', () => {
    it('keeps one button element, and its focus, when Skip becomes Continue (DW-583)', () => {
      const { rerender } = render(
        <OnboardingFooter
          kind="step2"
          hasStatus={false}
          onBack={vi.fn()}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      const node = skip()!;
      node.focus();
      rerender(
        <OnboardingFooter
          kind="step2"
          hasStatus
          onBack={vi.fn()}
          onSkip={vi.fn()}
          onContinue={vi.fn()}
        />
      );
      expect(proceed()).toBe(node);
      expect(node).toHaveFocus();
    });

    it('has Back and Skip while no row has a status', () => {
      const onBack = vi.fn();
      const onSkip = vi.fn();
      render(
        <OnboardingFooter
          kind="step2"
          hasStatus={false}
          onBack={onBack}
          onSkip={onSkip}
          onContinue={vi.fn()}
        />
      );

      expect(proceed()).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(onSkip).toHaveBeenCalledTimes(1);
      expect(back()).toHaveAttribute('data-variant', 'ghost');
    });

    it('has Back and a primary Continue once a row has a status', () => {
      const onContinue = vi.fn();
      render(
        <OnboardingFooter
          kind="step2"
          hasStatus
          onBack={vi.fn()}
          onSkip={vi.fn()}
          onContinue={onContinue}
        />
      );

      expect(skip()).not.toBeInTheDocument();
      expect(back()).toBeInTheDocument();
      expect(proceed()).toHaveTextContent('Continue');
      expect(proceed()).toHaveAttribute('data-variant', 'default');
      fireEvent.click(proceed()!);
      expect(onContinue).toHaveBeenCalledTimes(1);
    });
  });

  describe('guide', () => {
    it.each([
      ['none', 'outline', 'Continue'],
      ['success', 'default', 'Continue'],
      ['failed', 'outline', 'Continue without AI'],
    ] as const)(
      'with result %s shows Back, no Skip and a %s "%s"',
      (result, variant, label) => {
        const onBack = vi.fn();
        const onContinue = vi.fn();
        render(
          <OnboardingFooter
            kind="guide"
            result={result}
            onBack={onBack}
            onContinue={onContinue}
          />
        );

        expect(skip()).not.toBeInTheDocument();
        const button = proceed()!;
        expect(button).toHaveTextContent(new RegExp(`^${label}$`));
        expect(button).toHaveAttribute('data-variant', variant);
        expect(button).toBeEnabled();
        fireEvent.click(button);
        fireEvent.click(back()!);
        expect(onContinue).toHaveBeenCalledTimes(1);
        expect(onBack).toHaveBeenCalledTimes(1);
      }
    );
  });

  describe('step 3', () => {
    it('has Back only', () => {
      const onBack = vi.fn();
      render(<OnboardingFooter kind="step3" onBack={onBack} />);

      expect(skip()).not.toBeInTheDocument();
      expect(proceed()).not.toBeInTheDocument();
      expect(screen.getAllByRole('button')).toHaveLength(1);
      fireEvent.click(back()!);
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });
});

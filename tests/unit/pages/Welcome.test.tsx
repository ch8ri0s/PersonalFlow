/**
 * @vitest-environment happy-dom
 *
 * Step 1 of 3 inside the onboarding frame (Story 93.1). The interim content
 * keeps today's three path buttons (same test ids) until Story 93.3 / 89.2.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
const mockRecordStep = vi.fn().mockResolvedValue(undefined);
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 1,
    status: { state: 'not_started', step: 1, completed: false },
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: vi.fn(),
    recordStep: mockRecordStep,
  }),
}));

const { Welcome } = await import('../../../src/renderer/src/pages/Welcome');

const renderWelcome = () =>
  render(
    <MemoryRouter initialEntries={['/welcome']}>
      <Welcome />
    </MemoryRouter>
  );

describe('Welcome (step 1 of 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders inside an onboarding pane as step 1', () => {
    renderWelcome();
    expect(screen.getByTestId('welcome-screen')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Step 1 of 3: Bring your contacts in'
    );
    expect(screen.getByTestId('step-indicator')).toHaveTextContent(
      'Step 1 of 3'
    );
  });

  it('records step 1 on entry', () => {
    renderWelcome();
    expect(mockRecordStep).toHaveBeenCalledWith(1);
  });

  it('shows the privacy line', () => {
    renderWelcome();
    expect(screen.getByTestId('onboarding-privacy')).toHaveTextContent(
      'Contacts you add are stored on this computer.'
    );
  });

  it('has the labelled language control in the pane header', () => {
    renderWelcome();
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveAttribute(
      'data-testid',
      'language-selector'
    );
  });

  describe('interim path buttons (until Story 93.3)', () => {
    it.each([
      ['welcome-path-gmail', '/onboarding/gmail'],
      ['welcome-path-linkedin', '/onboarding/linkedin'],
      ['welcome-path-manual', '/onboarding/manual'],
    ])('%s navigates to %s', (testId, route) => {
      renderWelcome();
      fireEvent.click(screen.getByTestId(testId));
      expect(mockNavigate).toHaveBeenCalledWith(route);
    });
  });

  describe('footer (step 1)', () => {
    it('has no Back', () => {
      renderWelcome();
      expect(screen.queryByTestId('onboarding-back')).not.toBeInTheDocument();
    });

    it('Skip goes to step 2 without completing onboarding', async () => {
      renderWelcome();
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai')
      );
      expect(mockCompleteOnboarding).not.toHaveBeenCalled();
    });

    it('offers no Continue while no contact is stored (count wiring is 93.3)', () => {
      renderWelcome();
      expect(
        screen.queryByTestId('onboarding-continue')
      ).not.toBeInTheDocument();
    });
  });
});

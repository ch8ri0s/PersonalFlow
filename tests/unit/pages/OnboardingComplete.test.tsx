/**
 * @vitest-environment happy-dom
 *
 * Step 3 of 3, "Setup complete", inside the onboarding frame (Story 93.1).
 * The summary tiles are Story 93.9's; here the step has a placeholder, the
 * two exits that set `onboarding_completed`, and a Back-only footer.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';

const mockNavigate = vi.fn();
// Exits into shell routes go through the store's navigateClassic, so a
// stored Graph mode lands in Classic (Story 86.7).
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockRecordStep = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 3,
    status: { state: 'in_progress', step: 3, completed: false },
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: vi.fn(),
    recordStep: mockRecordStep,
  }),
}));

const { OnboardingComplete } =
  await import('../../../src/renderer/src/pages/onboarding/OnboardingComplete');

const renderStep3 = () =>
  render(
    <MemoryRouter initialEntries={['/onboarding/complete']}>
      <OnboardingComplete />
    </MemoryRouter>
  );

describe('OnboardingComplete (step 3 of 3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
  });

  it('renders as step 3 with the summary placeholder for Story 93.9', () => {
    renderStep3();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Step 3 of 3: Setup complete'
    );
    expect(
      screen.getByTestId('onboarding-summary-placeholder')
    ).toHaveAttribute('data-story', '93.9');
    expect(screen.getByTestId('onboarding-privacy')).toBeInTheDocument();
  });

  it('records step 3 on entry', () => {
    renderStep3();
    expect(mockRecordStep).toHaveBeenCalledWith(3);
  });

  it.each([
    ['onboarding-open-graph', 'Open the graph', '/network'],
    ['onboarding-open-contacts', 'Open contacts', '/contacts'],
  ])(
    '%s ("%s") completes onboarding and opens %s',
    async (testId, label, route) => {
      renderStep3();
      const button = screen.getByTestId(testId);
      expect(button).toHaveTextContent(label);

      fireEvent.click(button);

      await waitFor(() => expect(mockCompleteOnboarding).toHaveBeenCalled());
      expect(mockNavigateClassic).toHaveBeenCalledWith(route);
    }
  );

  it('leaves before the completion write lands (no flash of the dashboard redirect)', async () => {
    let finishWrite: (value: boolean) => void = () => undefined;
    mockCompleteOnboarding.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finishWrite = resolve;
        })
    );
    renderStep3();

    fireEvent.click(screen.getByTestId('onboarding-open-contacts'));

    expect(mockCompleteOnboarding).toHaveBeenCalledTimes(1);
    expect(mockNavigateClassic).toHaveBeenCalledWith('/contacts');
    finishWrite(true);
  });

  it('has a Back-only footer that returns to step 2', () => {
    renderStep3();
    expect(screen.queryByTestId('onboarding-skip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('onboarding-continue')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('onboarding-back'));
    expect(mockNavigate).toHaveBeenCalledWith('/onboarding/ai');
    expect(mockCompleteOnboarding).not.toHaveBeenCalled();
  });
});

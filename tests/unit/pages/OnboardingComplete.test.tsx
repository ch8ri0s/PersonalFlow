/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';

const mockNavigate = vi.fn();
// Exits into shell routes go through the store's navigateClassic, so a
// stored Graph mode lands in Classic (Story 86.7).
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);

let mockSearchParams = new URLSearchParams();

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams],
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 0,
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: vi.fn(),
  }),
}));

const { OnboardingComplete } =
  await import('../../../src/renderer/src/pages/onboarding/OnboardingComplete');

describe('OnboardingComplete page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
    mockSearchParams = new URLSearchParams();
  });

  describe('AC1: Gmail completion stats with celebration', () => {
    beforeEach(() => {
      mockSearchParams = new URLSearchParams({
        path: 'gmail',
        contacts: '42',
        companies: '15',
        relationships: '28',
      });
    });

    it('renders celebration header with checkmark', () => {
      render(<OnboardingComplete />);
      expect(screen.getByTestId('celebration-header')).toBeInTheDocument();
      expect(screen.getByText('Setup Complete')).toBeInTheDocument();
    });

    it('renders the completion title', () => {
      render(<OnboardingComplete />);
      expect(screen.getByText("You're All Set!")).toBeInTheDocument();
    });

    it('renders Gmail stats with contacts, companies, and relationships', () => {
      render(<OnboardingComplete />);
      const gmailStats = screen.getByTestId('gmail-stats');
      expect(gmailStats).toBeInTheDocument();
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('15')).toBeInTheDocument();
      expect(screen.getByText('28')).toBeInTheDocument();
    });

    it('shows "Start Exploring" button text for Gmail path', () => {
      render(<OnboardingComplete />);
      expect(screen.getByText('Start Exploring')).toBeInTheDocument();
    });

    it('does not show next steps section for Gmail path', () => {
      render(<OnboardingComplete />);
      expect(screen.queryByTestId('next-steps')).not.toBeInTheDocument();
    });
  });

  describe('AC2: Manual completion stats with next steps', () => {
    beforeEach(() => {
      mockSearchParams = new URLSearchParams({
        path: 'manual',
        contacts: '3',
      });
    });

    it('renders manual stats with contacts count', () => {
      render(<OnboardingComplete />);
      const manualStats = screen.getByTestId('manual-stats');
      expect(manualStats).toBeInTheDocument();
    });

    it('shows plural form for multiple contacts', () => {
      render(<OnboardingComplete />);
      expect(screen.getByText('3 contacts created')).toBeInTheDocument();
    });

    it('shows singular form for single contact', () => {
      mockSearchParams = new URLSearchParams({
        path: 'manual',
        contacts: '1',
      });
      render(<OnboardingComplete />);
      expect(screen.getByText('1 contact created')).toBeInTheDocument();
    });

    it('renders next steps suggestions', () => {
      render(<OnboardingComplete />);
      const nextSteps = screen.getByTestId('next-steps');
      expect(nextSteps).toBeInTheDocument();
      expect(screen.getByText('Add more contacts')).toBeInTheDocument();
      expect(
        screen.getByText('Connect Gmail to discover contacts')
      ).toBeInTheDocument();
      expect(
        screen.getByText('Explore your network graph')
      ).toBeInTheDocument();
    });

    it('shows "Go to Dashboard" button text for manual path', () => {
      render(<OnboardingComplete />);
      expect(screen.getByText('Go to Dashboard')).toBeInTheDocument();
    });

    it('does not show Gmail stats for manual path', () => {
      render(<OnboardingComplete />);
      expect(screen.queryByTestId('gmail-stats')).not.toBeInTheDocument();
    });
  });

  describe('AC4: Connection revelation for Gmail path', () => {
    it('shows connection revelation when connections exist', () => {
      const connections = [
        { company: 'Acme Corp', count: 3 },
        { company: 'Widget Inc', count: 2 },
      ];
      mockSearchParams = new URLSearchParams({
        path: 'gmail',
        contacts: '10',
        companies: '5',
        relationships: '8',
        connections: JSON.stringify(connections),
      });

      render(<OnboardingComplete />);
      const revelation = screen.getByTestId('connection-revelation');
      expect(revelation).toBeInTheDocument();
      expect(screen.getByText('Connections Discovered')).toBeInTheDocument();
      expect(
        screen.getByText('3 contacts work at Acme Corp!')
      ).toBeInTheDocument();
      expect(
        screen.getByText('2 contacts work at Widget Inc!')
      ).toBeInTheDocument();
    });

    it('does not show revelation when no connections provided', () => {
      mockSearchParams = new URLSearchParams({
        path: 'gmail',
        contacts: '10',
        companies: '5',
        relationships: '8',
      });

      render(<OnboardingComplete />);
      expect(
        screen.queryByTestId('connection-revelation')
      ).not.toBeInTheDocument();
    });

    it('handles invalid connections JSON gracefully', () => {
      mockSearchParams = new URLSearchParams({
        path: 'gmail',
        contacts: '10',
        companies: '5',
        relationships: '8',
        connections: 'not-valid-json',
      });

      render(<OnboardingComplete />);
      // Should not crash, just not show revelation
      expect(
        screen.queryByTestId('connection-revelation')
      ).not.toBeInTheDocument();
    });
  });

  describe('AC5: Onboarding marked complete on "Go to Dashboard" click', () => {
    it('calls completeOnboarding and navigates to dashboard', async () => {
      mockSearchParams = new URLSearchParams({
        path: 'manual',
        contacts: '1',
      });

      render(<OnboardingComplete />);
      const button = screen.getByTestId('go-to-dashboard');
      fireEvent.click(button);

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
    });

    it('calls completeOnboarding for Gmail path too', async () => {
      mockSearchParams = new URLSearchParams({
        path: 'gmail',
        contacts: '42',
        companies: '15',
        relationships: '28',
      });

      render(<OnboardingComplete />);
      const button = screen.getByTestId('go-to-dashboard');
      fireEvent.click(button);

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
    });
  });

  describe('AC: LinkedIn completion stats and next steps', () => {
    beforeEach(() => {
      mockSearchParams = new URLSearchParams({
        path: 'linkedin',
        contacts: '5',
        companies: '3',
      });
    });

    it('renders LinkedIn stats with contacts and companies', () => {
      render(<OnboardingComplete />);
      const linkedinStats = screen.getByTestId('linkedin-stats');
      expect(linkedinStats).toBeInTheDocument();
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument();
    });

    it('renders LinkedIn-specific next steps', () => {
      render(<OnboardingComplete />);
      const nextSteps = screen.getByTestId('linkedin-next-steps');
      expect(nextSteps).toBeInTheDocument();
      expect(
        screen.getByText('Keep browsing LinkedIn to grow your network')
      ).toBeInTheDocument();
      expect(screen.getByText('Try Gmail import too')).toBeInTheDocument();
    });

    it('does not show Gmail stats or manual stats', () => {
      render(<OnboardingComplete />);
      expect(screen.queryByTestId('gmail-stats')).not.toBeInTheDocument();
      expect(screen.queryByTestId('manual-stats')).not.toBeInTheDocument();
    });

    it('shows "Go to Dashboard" button text for LinkedIn path', () => {
      render(<OnboardingComplete />);
      expect(screen.getByText('Go to Dashboard')).toBeInTheDocument();
    });

    it('calls completeOnboarding and navigates on dashboard click', async () => {
      render(<OnboardingComplete />);
      fireEvent.click(screen.getByTestId('go-to-dashboard'));

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
        expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
      });
    });
  });

  describe('Edge cases', () => {
    it('defaults to manual path when no path param provided', () => {
      mockSearchParams = new URLSearchParams();

      render(<OnboardingComplete />);
      expect(screen.getByTestId('manual-stats')).toBeInTheDocument();
      expect(screen.getByTestId('next-steps')).toBeInTheDocument();
    });

    it('defaults contacts count to 0 when not provided', () => {
      mockSearchParams = new URLSearchParams({ path: 'manual' });

      render(<OnboardingComplete />);
      expect(screen.getByText('0 contacts created')).toBeInTheDocument();
    });
  });
});

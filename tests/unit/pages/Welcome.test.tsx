/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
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

// Import after mocks are set up
const { Welcome } = await import('../../../src/renderer/src/pages/Welcome');

describe('Welcome page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AC1: Welcome Screen Rendering', () => {
    it('renders the PersonalFLOW title', () => {
      render(<Welcome />);
      expect(screen.getByText(/PersonalFLOW/i)).toBeInTheDocument();
    });

    it('renders the subtitle/value proposition', () => {
      render(<Welcome />);
      expect(screen.getByText(/local-first/i)).toBeInTheDocument();
    });

    it('renders the Connect Gmail path', () => {
      render(<Welcome />);
      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
    });

    it('renders the Add Your First Contact path', () => {
      render(<Welcome />);
      expect(screen.getByText('Add Your First Contact')).toBeInTheDocument();
    });

    it('renders the Skip for now link', () => {
      render(<Welcome />);
      expect(screen.getByText(/skip for now/i)).toBeInTheDocument();
    });
  });

  describe('AC2: Path Descriptions', () => {
    it('shows Gmail path description about discovering contacts', () => {
      render(<Welcome />);
      expect(screen.getByText(/discover.*contacts/i)).toBeInTheDocument();
    });

    it('shows manual path description about manual entry', () => {
      render(<Welcome />);
      expect(screen.getByText(/manually/i)).toBeInTheDocument();
    });
  });

  describe('AC3: Skip Onboarding', () => {
    it('navigates to dashboard and completes onboarding when skip is clicked', async () => {
      render(<Welcome />);

      const skipLink = screen.getByText(/skip for now/i);
      fireEvent.click(skipLink);

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
    });
  });

  describe('AC5: Path Navigation', () => {
    it('navigates to Gmail onboarding when Connect Gmail is clicked', () => {
      render(<Welcome />);

      const gmailButton = screen.getByRole('button', {
        name: /connect gmail/i,
      });
      fireEvent.click(gmailButton);

      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/gmail');
    });

    it('navigates to manual onboarding when Add Contact is clicked', () => {
      render(<Welcome />);

      const manualButton = screen.getByRole('button', {
        name: /add your first contact/i,
      });
      fireEvent.click(manualButton);

      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/manual');
    });
  });
});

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
const mockSetLanguage = vi.fn().mockResolvedValue(undefined);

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

vi.mock('../../../src/renderer/src/hooks/app/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'onboarding.welcome.subtitle':
          "Your private, local-first CRM. Choose how you'd like to get started.",
        'onboarding.welcome.gmailPath.title': 'Connect Gmail',
        'onboarding.welcome.gmailPath.description':
          'Automatically discover your contacts from your email history',
        'onboarding.welcome.linkedinPath.title': 'Connect LinkedIn Extension',
        'onboarding.welcome.linkedinPath.description':
          'Capture LinkedIn profiles while browsing with our Chrome extension',
        'onboarding.welcome.linkedinPath.compatibility':
          'Chrome, Edge, Brave, Arc',
        'onboarding.welcome.manualPath.title': 'Add Your First Contact',
        'onboarding.welcome.manualPath.description':
          'Get started by manually entering your key contacts',
        'onboarding.welcome.skip': 'Skip for now',
        'onboarding.welcome.skipAriaLabel':
          'Skip onboarding and go to dashboard',
        'onboarding.welcome.languageSelector': 'Select language',
        'onboarding.welcome.systemLanguage': 'System',
      };
      return translations[key] || key;
    },
    setLanguage: mockSetLanguage,
    currentLanguage: 'en',
    supportedLanguages: { en: 'English', fr: 'Français' },
    isReady: true,
  }),
}));

// Import after mocks are set up
const { Welcome } = await import('../../../src/renderer/src/pages/Welcome');

describe('Welcome page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
  });

  describe('AC1: Welcome Screen Rendering', () => {
    it('renders the PersonalFLOW logo', () => {
      render(<Welcome />);
      expect(screen.getByAltText('PersonalFLOW')).toBeInTheDocument();
    });

    it('renders the subtitle/value proposition', () => {
      render(<Welcome />);
      expect(screen.getByText(/local-first/i)).toBeInTheDocument();
    });

    it('renders the Connect Gmail path', () => {
      render(<Welcome />);
      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
    });

    it('renders the LinkedIn Extension path', () => {
      render(<Welcome />);
      expect(
        screen.getByText('Connect LinkedIn Extension')
      ).toBeInTheDocument();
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

    it('shows LinkedIn path description about Chrome extension', () => {
      render(<Welcome />);
      expect(screen.getByText(/Chrome extension/i)).toBeInTheDocument();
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
      expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
    });

    it('navigates to dashboard even if completeOnboarding fails', async () => {
      mockCompleteOnboarding.mockRejectedValueOnce(
        new Error('Backend unavailable')
      );
      render(<Welcome />);

      const skipLink = screen.getByText(/skip for now/i);
      fireEvent.click(skipLink);

      await waitFor(() => {
        expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
      });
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

    it('navigates to LinkedIn onboarding when LinkedIn Extension is clicked', () => {
      render(<Welcome />);

      const linkedinButton = screen.getByRole('button', {
        name: /connect linkedin extension/i,
      });
      fireEvent.click(linkedinButton);

      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/linkedin');
    });
  });

  describe('Language Selector', () => {
    it('renders the language selector button', () => {
      render(<Welcome />);
      expect(screen.getByTestId('language-selector')).toBeInTheDocument();
    });

    it('defaults to System when no explicit language choice in localStorage', () => {
      render(<Welcome />);
      const selector = screen.getByTestId('language-selector');
      expect(selector).toHaveTextContent('System');
    });

    it('picks a language from the keyboard', () => {
      render(<Welcome />);
      fireEvent.click(screen.getByTestId('language-selector'));

      const french = screen
        .getAllByRole('option')
        .find((option) => option.textContent === 'Français');
      expect(french).toHaveAttribute('tabindex', '0');
      fireEvent.keyDown(french as HTMLElement, { key: 'Enter' });

      expect(mockSetLanguage).toHaveBeenCalledWith('fr');
    });

    it('opens dropdown when clicked and shows all options', () => {
      render(<Welcome />);
      const selector = screen.getByTestId('language-selector');
      fireEvent.click(selector);

      expect(screen.getByRole('listbox')).toBeInTheDocument();
      const options = screen.getAllByRole('option');
      expect(options).toHaveLength(3); // System, English, Français
    });

    it('calls setLanguage when a language is selected', async () => {
      render(<Welcome />);
      const selector = screen.getByTestId('language-selector');
      fireEvent.click(selector);

      const frOption = screen.getByRole('option', { name: /Français/i });
      fireEvent.click(frOption);

      await waitFor(() => {
        expect(mockSetLanguage).toHaveBeenCalledWith('fr');
      });
    });
  });
});

/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

// ============================================================================
// Mock all hooks to prevent infinite useEffect loops
// ============================================================================
// The ContactIntelligencePanel useEffect has unstable deps (hook return objects)
// which causes infinite re-renders. Mocking hooks at module level avoids this.

const mockScanForDuplicates = vi.fn();
const mockLoadSuggestions = vi.fn();
const mockLoadContact = vi.fn();

vi.mock('../../src/renderer/src/components/ContactIntelligence/hooks', () => ({
  useContactEnhancement: () => ({
    contact: null,
    enhancement: {
      loading: false,
      error: null,
      debugInfo: [],
      profileData: null,
    },
    enhance: vi.fn(),
    reset: vi.fn(),
    getEnhancementSummary: vi.fn(),
    getDebugLog: vi.fn(),
    loadContact: mockLoadContact,
  }),
  useGmailSuggestions: () => ({
    suggestions: [],
    loading: false,
    error: null,
    pagination: { currentPage: 1, totalPages: 1, itemsPerPage: 10 },
    blacklist: new Set(),
    loadSuggestions: mockLoadSuggestions,
    rejectSuggestion: vi.fn(),
    addToBlacklist: vi.fn(),
    changePage: vi.fn(),
    reset: vi.fn(),
    getSuggestionById: vi.fn(),
    isBlacklisted: vi.fn(),
    filterSuggestions: vi.fn(),
    getStats: {
      total: 0,
      averageRelevanceScore: 0,
      averageFrequency: 0,
      sourceBreakdown: { gmail: 0, calendar: 0 },
      relationshipTypes: {},
    },
    refresh: vi.fn(),
  }),
  useDuplicateScanProgress: () => null,
  useDuplicateDetection: () => ({
    duplicates: [],
    loading: false,
    error: null,
    cancelled: false,
    mergeInProgress: new Set(),
    scanForDuplicates: mockScanForDuplicates,
    mergeDuplicate: vi.fn(),
    previewMerge: vi.fn(),
    reset: vi.fn(),
    getDuplicateById: vi.fn(),
    isMergeInProgress: vi.fn(),
    getStats: vi.fn(),
    filterByConfidence: vi.fn(),
  }),
  useContactModalState: () => ({
    isModalOpen: vi.fn().mockReturnValue(false),
    getModalData: vi.fn().mockReturnValue(null),
    openDuplicatePreviewModal: vi.fn(),
    closeDuplicatePreviewModal: vi.fn(),
    openGmailDetailModal: vi.fn(),
    closeGmailDetailModal: vi.fn(),
    openStandardContactModal: vi.fn(),
    closeStandardContactModal: vi.fn(),
  }),
  useContactIntelligenceAnalytics: () => ({
    trackEnhancement: vi.fn(),
    trackDuplicateDetection: vi.fn(),
    trackGmailSuggestion: vi.fn(),
    trackModalOpen: vi.fn(),
    trackModalClose: vi.fn(),
    trackPanelInteraction: vi.fn(),
    trackSearch: vi.fn(),
    trackPerformance: vi.fn(),
    trackFeatureUsage: vi.fn(),
    trackError: vi.fn(),
    trackFeedback: vi.fn(),
    trackDataQuality: vi.fn(),
    trackExperiment: vi.fn(),
    trackBatchOperation: vi.fn(),
    createTimer: vi.fn(),
    trackSession: vi.fn(),
  }),
  useContactNameParsing: () => ({
    parseFromGmailSuggestion: vi.fn().mockReturnValue({
      firstName: 'John',
      lastName: 'Smith',
      name: 'John Smith',
    }),
    parseName: vi.fn(),
  }),
}));

// Mock useTranslation hook
vi.mock('../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tIntelligence: (key: string, _params?: any) => key,
    t: (key: string) => key,
  }),
}));

// Mock UI components to avoid rendering issues
vi.mock('../../src/renderer/src/ui', () => ({
  Tabs: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tabs' }, children),
  TabsContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tabs-content' }, children),
  TabsList: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tabs-list' }, children),
  TabsTrigger: ({ children }: any) =>
    React.createElement('button', { 'data-testid': 'tabs-trigger' }, children),
  Alert: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'alert' }, children),
  AlertDescription: ({ children }: any) =>
    React.createElement(
      'div',
      { 'data-testid': 'alert-description' },
      children
    ),
}));

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  AlertTriangle: () =>
    React.createElement('span', { 'data-testid': 'alert-icon' }),
}));

// Mock the component modules to avoid complex renders
vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/DuplicateContactsPanel',
  () => ({
    default: () =>
      React.createElement('div', { 'data-testid': 'duplicate-contacts-panel' }),
  })
);

vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel',
  () => ({
    default: () =>
      React.createElement('div', { 'data-testid': 'gmail-suggestions-panel' }),
  })
);

vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/ContactEnhancementPanel',
  () => ({
    default: () =>
      React.createElement('div', {
        'data-testid': 'contact-enhancement-panel',
      }),
  })
);

vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/ProfileDataPanel',
  () => ({
    default: () =>
      React.createElement('div', { 'data-testid': 'profile-data-panel' }),
  })
);

// Mock modals
vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/DuplicateMergeModal',
  () => ({
    default: () =>
      React.createElement('div', { 'data-testid': 'duplicate-merge-modal' }),
  })
);

vi.mock(
  '../../src/renderer/src/components/ContactIntelligence/GmailContactModal',
  () => ({
    default: () =>
      React.createElement('div', { 'data-testid': 'gmail-contact-modal' }),
  })
);

vi.mock('../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: () =>
    React.createElement('div', { 'data-testid': 'contact-modal' }),
}));

// Import after all mocks are set up
import ContactIntelligencePanel from '../../src/renderer/src/components/ContactIntelligence/ContactIntelligencePanel';

describe('Gmail Suggestion Automatic Startup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe('Service Availability Detection', () => {
    it('should automatically call duplicate detection and Gmail suggestions on component mount', async () => {
      render(React.createElement(ContactIntelligencePanel));

      // useEffect fires on mount (no selectedContactId) → calls both services
      await waitFor(
        () => {
          expect(mockScanForDuplicates).toHaveBeenCalled();
          expect(mockLoadSuggestions).toHaveBeenCalled();
        },
        { timeout: 3000 }
      );
    });

    it('should start loading suggestions directly (no pre-check)', async () => {
      render(React.createElement(ContactIntelligencePanel));

      // loadSuggestions is called without any pre-check
      await waitFor(
        () => {
          expect(mockLoadSuggestions).toHaveBeenCalled();
        },
        { timeout: 3000 }
      );

      // scanForDuplicates is also called
      expect(mockScanForDuplicates).toHaveBeenCalled();
    });
  });

  describe('Automatic Initialization Behavior', () => {
    it('should initialize suggestions automatically on component mount (no selected contact)', async () => {
      render(React.createElement(ContactIntelligencePanel));

      await waitFor(
        () => {
          expect(mockScanForDuplicates).toHaveBeenCalled();
          expect(mockLoadSuggestions).toHaveBeenCalled();
        },
        { timeout: 3000 }
      );
    });

    it('should not auto-initialize suggestions when a specific contact is selected', async () => {
      const selectedContactId = 'contact-123';

      render(
        React.createElement(ContactIntelligencePanel, { selectedContactId })
      );

      // Wait briefly to confirm no calls
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(mockLoadSuggestions).not.toHaveBeenCalled();
      expect(mockScanForDuplicates).not.toHaveBeenCalled();

      // Should load contact-specific data instead
      expect(mockLoadContact).toHaveBeenCalledWith('contact-123');
    });
  });

  describe('Service Integration', () => {
    it('should properly coordinate between duplicate detection and suggestion services', async () => {
      render(React.createElement(ContactIntelligencePanel));

      // Both services should be called when no contact is selected
      await waitFor(
        () => {
          expect(mockScanForDuplicates).toHaveBeenCalled();
          expect(mockLoadSuggestions).toHaveBeenCalled();
        },
        { timeout: 3000 }
      );
    });

    it('should call both services in the same effect cycle', async () => {
      render(React.createElement(ContactIntelligencePanel));

      await waitFor(
        () => {
          expect(mockScanForDuplicates).toHaveBeenCalledTimes(1);
          expect(mockLoadSuggestions).toHaveBeenCalledTimes(1);
        },
        { timeout: 3000 }
      );
    });
  });

  describe('Error Handling', () => {
    it('should call both services even when rendering without props', async () => {
      // Verify the component renders and triggers the effect
      const { container } = render(
        React.createElement(ContactIntelligencePanel)
      );

      await waitFor(
        () => {
          expect(mockScanForDuplicates).toHaveBeenCalled();
          expect(mockLoadSuggestions).toHaveBeenCalled();
        },
        { timeout: 3000 }
      );

      // Component should render the tabs view (not enhancement view)
      expect(container.querySelector('[data-testid="tabs"]')).toBeTruthy();
    });

    it('should render enhancement view when selectedContactId is provided', async () => {
      const { container } = render(
        React.createElement(ContactIntelligencePanel, {
          selectedContactId: 'contact-123',
        })
      );

      // Should NOT render tabs
      expect(container.querySelector('[data-testid="tabs"]')).toBeFalsy();

      // Should call loadContact instead
      expect(mockLoadContact).toHaveBeenCalledWith('contact-123');
      expect(mockScanForDuplicates).not.toHaveBeenCalled();
      expect(mockLoadSuggestions).not.toHaveBeenCalled();
    });
  });
});

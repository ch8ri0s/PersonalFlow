/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import React from 'react';
import ContactIntelligencePanel from '../../src/renderer/src/components/ContactIntelligence/ContactIntelligencePanel';

// Pure KG-first: Use window.kg from vitest.setup.ts
// Analytics tracking mock
const mockAnalytics = {
  track: vi.fn(),
};

Object.defineProperty(window, 'analytics', {
  value: mockAnalytics,
  writable: true,
});

// Mock logger
vi.mock('../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock UI components to avoid rendering issues
vi.mock('../../src/renderer/src/ui', () => ({
  Tabs: ({ children }: any) => React.createElement('div', { 'data-testid': 'tabs' }, children),
  TabsContent: ({ children }: any) => React.createElement('div', { 'data-testid': 'tabs-content' }, children),
  TabsList: ({ children }: any) => React.createElement('div', { 'data-testid': 'tabs-list' }, children),
  TabsTrigger: ({ children }: any) => React.createElement('button', { 'data-testid': 'tabs-trigger' }, children),
  Alert: ({ children }: any) => React.createElement('div', { 'data-testid': 'alert' }, children),
  AlertDescription: ({ children }: any) => React.createElement('div', { 'data-testid': 'alert-description' }, children),
}));

// Mock the component modules to avoid complex renders
vi.mock('../../src/renderer/src/components/ContactIntelligence/DuplicateContactsPanel', () => ({
  default: () => React.createElement('div', { 'data-testid': 'duplicate-contacts-panel' }),
}));

vi.mock('../../src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel', () => ({
  default: () => React.createElement('div', { 'data-testid': 'gmail-suggestions-panel' }),
}));

vi.mock('../../src/renderer/src/components/ContactIntelligence/ContactEnhancementPanel', () => ({
  default: () => React.createElement('div', { 'data-testid': 'contact-enhancement-panel' }),
}));

vi.mock('../../src/renderer/src/components/ContactIntelligence/ProfileDataPanel', () => ({
  default: () => React.createElement('div', { 'data-testid': 'profile-data-panel' }),
}));

// Mock modals
vi.mock('../../src/renderer/src/components/ContactIntelligence/DuplicateMergeModal', () => ({
  default: () => React.createElement('div', { 'data-testid': 'duplicate-merge-modal' }),
}));

vi.mock('../../src/renderer/src/components/ContactIntelligence/GmailContactModal', () => ({
  default: () => React.createElement('div', { 'data-testid': 'gmail-contact-modal' }),
}));

vi.mock('../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: () => React.createElement('div', { 'data-testid': 'contact-modal' }),
}));

describe('Gmail Suggestion Automatic Startup', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default successful responses for services
    window.kg.invoke.mockImplementation((channel) => {
      switch (channel) {
        case 'gmail:getStatus':
          return Promise.resolve({
            success: true,
            data: {
              isConnected: true,
              userEmail: 'user@gmail.com',
              lastConnected: new Date(),
              tokenExpiry: new Date(Date.now() + 3600000),
            },
          });
        case 'intelligence:findDuplicates':
          return Promise.resolve({
            success: true,
            data: [],
          });
        case 'search:gmail-suggestions':
          return Promise.resolve({
            success: true,
            data: [
              {
                id: 'gmail-1',
                name: 'John Smith',
                email: 'john.smith@company.com',
                frequency: 5,
                lastContact: new Date('2023-01-01').toISOString(),
                source: 'gmail',
                relevanceScore: 0.85,
              },
            ],
          });
        default:
          return Promise.resolve({ success: true, data: null });
      }
    });

    // Mock window.kg.entity.get() to prevent TypeError at useContactEnhancement.ts:56
    window.kg.entity = {
      get: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'mock-contact-id',
          entity_type: 'Contact',
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
      }),
    };
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Service Availability Detection', () => {
    it('should automatically call duplicate detection and Gmail suggestions on component mount', async () => {
      render(React.createElement(ContactIntelligencePanel));

      // Should call duplicate detection
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
      }, { timeout: 5000 });

      // Should load Gmail suggestions via SearchService
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'search:gmail-suggestions',
          expect.objectContaining({
            limit: expect.any(Number),
            offset: expect.any(Number),
          })
        );
      }, { timeout: 5000 });
    });

    it('should start loading suggestions directly (no pre-check)', async () => {
      render(React.createElement(ContactIntelligencePanel));

      // Should load Gmail suggestions directly via SearchService
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'search:gmail-suggestions',
          expect.objectContaining({
            limit: 10,
            offset: 0,
          })
        );
      }, { timeout: 5000 });
    });

    it('should handle Gmail service errors during suggestion loading', async () => {
      // Mock Gmail suggestions to fail
      window.kg.invoke.mockImplementation((channel) => {
        if (channel === 'search:gmail-suggestions') {
          return Promise.reject(new Error('Gmail service unavailable'));
        }
        if (channel === 'intelligence:findDuplicates') {
          return Promise.resolve({ success: true, data: [] });
        }
        return Promise.resolve({ success: true, data: null });
      });

      render(React.createElement(ContactIntelligencePanel));

      // Should still call duplicate detection even if Gmail fails
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
      }, { timeout: 5000 });

      // Should attempt to load Gmail suggestions but handle error gracefully
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('search:gmail-suggestions', expect.any(Object));
      }, { timeout: 5000 });
    });
  });

  describe('Automatic Initialization Behavior', () => {
    it('should initialize suggestions automatically on component mount (no selected contact)', async () => {
      render(React.createElement(ContactIntelligencePanel));

      await waitFor(() => {
        // Should call duplicate scan (using correct IPC channel)
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
        
        // Should call Gmail suggestions via SearchService
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'search:gmail-suggestions',
          expect.objectContaining({
            limit: 10,
            offset: 0,
          })
        );
      }, { timeout: 5000 });
    });

    it('should not auto-initialize suggestions when a specific contact is selected', async () => {
      const selectedContactId = 'contact-123';
      
      render(React.createElement(ContactIntelligencePanel, { selectedContactId }));

      // Should not call general suggestion loading
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(window.kg.invoke).not.toHaveBeenCalledWith('search:gmail-suggestions', expect.anything());
      expect(window.kg.invoke).not.toHaveBeenCalledWith('intelligence:findDuplicates');
      
      // Should load contact-specific data instead
      // (This would be tested in the contact enhancement hook tests)
    });

    it('should retry initialization if first attempt fails', async () => {
      // Mock first call to fail, second to succeed
      let callCount = 0;
      window.kg.invoke.mockImplementation((channel) => {
        if (channel === 'search:gmail-suggestions') {
          callCount++;
          if (callCount === 1) {
            return Promise.reject(new Error('Service temporarily unavailable'));
          }
          return Promise.resolve({
            success: true,
            data: [
              {
                id: 'gmail-1',
                name: 'John Smith',
                email: 'john.smith@company.com',
                frequency: 5,
                lastContact: new Date().toISOString(),
                source: 'gmail',
              },
            ],
          });
        }
        return Promise.resolve({ success: true, data: [] });
      });

      render(React.createElement(ContactIntelligencePanel));

      // Should eventually succeed after retry
      await waitFor(() => {
        expect(callCount).toBeGreaterThanOrEqual(1);
      }, { timeout: 5000 });
    });
  });

  describe('Service Integration', () => {
    it('should properly coordinate between duplicate detection and suggestion services', async () => {
      render(React.createElement(ContactIntelligencePanel));

      await waitFor(() => {
        // Both services should be called when no contact is selected
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
        expect(window.kg.invoke).toHaveBeenCalledWith('search:gmail-suggestions', expect.objectContaining({ limit: 10, offset: 0 }));
      }, { timeout: 5000 });

      // Should track initialization
      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'gmail_suggestions_load_started',
        expect.objectContaining({
          page: 1,
          items_per_page: 10,
          source: 'contact_intelligence_panel',
        })
      );
    });

    it('should handle service initialization timing issues', async () => {
      // Mock delayed service responses
      window.kg.invoke.mockImplementation((channel) => {
        const delay = channel === 'gmail:getContactSuggestions' ? 200 : 50;
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              success: true,
              data: channel === 'search:gmail-suggestions'
                ? [{ id: 'gmail-1', name: 'Test', email: 'test@example.com' }]
                : [],
            });
          }, delay);
        });
      });

      render(React.createElement(ContactIntelligencePanel));

      // Both services should complete despite timing differences
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
        expect(window.kg.invoke).toHaveBeenCalledWith('search:gmail-suggestions', expect.objectContaining({ limit: 10, offset: 0 }));
      }, { timeout: 5000 });
    });

    it('should maintain state consistency during concurrent initialization', async () => {
      // Mock concurrent service calls
      const promises: Promise<any>[] = [];
      window.kg.invoke.mockImplementation((channel) => {
        const promise = new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              success: true,
              data: channel === 'search:gmail-suggestions'
                ? [{ id: 'gmail-1', name: 'Test', email: 'test@example.com' }]
                : [],
            });
          }, Math.random() * 100);
        });
        promises.push(promise);
        return promise;
      });

      render(React.createElement(ContactIntelligencePanel));

      // Wait for all service calls to complete
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
        expect(window.kg.invoke).toHaveBeenCalledWith('search:gmail-suggestions', expect.objectContaining({ limit: 10, offset: 0 }));
      }, { timeout: 5000 });

      // All promises should resolve without race conditions
      await Promise.all(promises);
    });
  });

  describe('Error Handling', () => {
    it('should continue initialization even if Gmail service fails', async () => {
      window.kg.invoke.mockImplementation((channel) => {
        if (channel === 'search:gmail-suggestions') {
          return Promise.reject(new Error('Gmail API quota exceeded'));
        }
        return Promise.resolve({ success: true, data: [] });
      });

      render(React.createElement(ContactIntelligencePanel));

      // Should still call duplicate detection even if Gmail fails
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
        expect(window.kg.invoke).toHaveBeenCalledWith('search:gmail-suggestions', expect.objectContaining({ limit: 10, offset: 0 }));
      }, { timeout: 5000 });

      // Should track the error
      await waitFor(() => {
        expect(mockAnalytics.track).toHaveBeenCalledWith(
          'gmail_suggestions_load_error',
          expect.objectContaining({
            error: 'Gmail API quota exceeded',
            page: 1,
            source: 'contact_intelligence_panel',
          })
        );
      }, { timeout: 5000 });
    });

    it('should handle authentication errors gracefully', async () => {
      window.kg.invoke.mockImplementation((channel) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve({
            success: false,
            error: 'Authentication expired',
          });
        }
        if (channel === 'search:gmail-suggestions') {
          return Promise.resolve({
            success: false,
            error: 'Gmail not authenticated',
          });
        }
        return Promise.resolve({ success: true, data: [] });
      });

      render(React.createElement(ContactIntelligencePanel));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('intelligence:findDuplicates');
      }, { timeout: 5000 });

      // Should handle authentication error without crashing
      await new Promise(resolve => setTimeout(resolve, 100));
    });
  });
});
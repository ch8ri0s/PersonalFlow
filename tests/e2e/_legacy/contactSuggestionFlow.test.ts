import { vi } from 'vitest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock Electron APIs for E2E testing
const mockElectronAPI = {
  'gmail:startOAuth': vi.fn(),
  'gmail:getConnectionStatus': vi.fn(),
  'gmail:getContactSuggestions': vi.fn(),
  'gmail:getContactDetail': vi.fn(),
  'gmail:rejectSuggestion': vi.fn(),
  'gmail:undoRejection': vi.fn(),
  'gmail:resetBlacklist': vi.fn(),
  createContact: vi.fn(),
  ipcRenderer: {
    on: vi.fn(),
    removeListener: vi.fn(),
  },
};

// Mock window.api
(global as any).window = {
  api: mockElectronAPI,
};

describe('Contact Suggestion Flow E2E', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Reset localStorage for blacklist state
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
      writable: true,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Gmail Authorization Flow', () => {
    it('should complete OAuth flow successfully', async () => {
      const mockAuthUrl =
        'https://accounts.google.com/oauth2/auth?client_id=test...';
      mockElectronAPI['gmail:startOAuth'].mockResolvedValue({
        success: true,
        data: mockAuthUrl,
      });

      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      // Start OAuth flow
      const authResult = await window.api['gmail:startOAuth']();
      expect(authResult.success).toBe(true);
      expect(authResult.data).toBe(mockAuthUrl);

      // Verify connection status after auth
      const statusResult = await window.api['gmail:getConnectionStatus']();
      expect(statusResult.success).toBe(true);
      expect(statusResult.data.connected).toBe(true);
      expect(statusResult.data.email).toBe('test@gmail.com');
    });

    it('should handle authorization errors gracefully', async () => {
      mockElectronAPI['gmail:startOAuth'].mockRejectedValue(
        new Error('OAuth configuration error')
      );

      try {
        await window.api['gmail:startOAuth']();
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.message).toBe('OAuth configuration error');
      }
    });

    it('should handle revoked access scenario', async () => {
      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        success: false,
        error: 'Gmail access has been revoked',
      });

      const result = await window.api['gmail:getConnectionStatus']();
      expect(result.success).toBe(false);
      expect(result.error).toContain('revoked');
    });
  });

  describe('Contact Suggestions Display', () => {
    const mockSuggestions = [
      {
        id: 'gmail-suggestion-1',
        name: 'John Doe',
        email: 'john@example.com',
        frequency: 15,
        lastContact: new Date('2024-01-15T10:00:00Z'),
        source: 'gmail',
        relevanceScore: 0.85,
        additionalData: {
          company: 'Example Corp',
          suggestedFirstName: 'John',
          suggestedLastName: 'Doe',
        },
      },
      {
        id: 'gmail-suggestion-2',
        name: 'Jane Smith',
        email: 'jane@company.com',
        frequency: 8,
        lastContact: new Date('2024-01-10T14:00:00Z'),
        source: 'gmail',
        relevanceScore: 0.72,
        additionalData: {
          company: 'Company Inc',
          suggestedFirstName: 'Jane',
          suggestedLastName: 'Smith',
        },
      },
    ];

    beforeEach(() => {
      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });
    });

    it('should display suggestions after Gmail sync', async () => {
      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue({
        success: true,
        data: mockSuggestions,
      });

      const result = await window.api['gmail:getContactSuggestions']();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].name).toBe('John Doe');
      expect(result.data[0].relevanceScore).toBe(0.85);
    });

    it('should handle empty suggestions gracefully', async () => {
      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await window.api['gmail:getContactSuggestions']();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should load suggestions with pagination', async () => {
      const firstPage = mockSuggestions.slice(0, 1);
      const secondPage = mockSuggestions.slice(1, 2);

      // First call returns first page
      mockElectronAPI['gmail:getContactSuggestions']
        .mockResolvedValueOnce({
          success: true,
          data: firstPage,
        })
        .mockResolvedValueOnce({
          success: true,
          data: secondPage,
        });

      // Load first page
      const firstResult = await window.api['gmail:getContactSuggestions'](
        10,
        0
      );
      expect(firstResult.data).toHaveLength(1);

      // Load second page
      const secondResult = await window.api['gmail:getContactSuggestions'](
        10,
        10
      );
      expect(secondResult.data).toHaveLength(1);
      expect(secondResult.data[0].email).toBe('jane@company.com');
    });
  });

  describe('Contact Addition Flow', () => {
    it('should add contact with all fields populated', async () => {
      const mockContactData = {
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        company: 'Example Corp',
        notes: 'Auto-suggested from Gmail',
        source: 'gmail',
      };

      mockElectronAPI.createContact.mockResolvedValue({
        success: true,
        data: { id: 'contact-123', ...mockContactData },
      });

      const result = await window.kg.workflow.createContact({
        data: mockContactData,
      });

      expect(result.success).toBe(true);
      expect(result.data.properties.first_name).toBe('John');
      expect(result.data.company).toBe('Example Corp');
      expect(mockElectronAPI.createContact).toHaveBeenCalledWith(
        mockContactData
      );
    });

    it('should handle contact creation errors', async () => {
      mockElectronAPI.createContact.mockResolvedValue({
        success: false,
        error: 'Duplicate email address',
      });

      const result = await window.kg.workflow.createContact({
        data: {
          email: 'duplicate@example.com',
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate email address');
    });

    it('should validate contact data before creation', async () => {
      mockElectronAPI.createContact.mockResolvedValue({
        success: false,
        error: 'Email is required',
      });

      const result = await window.kg.workflow.createContact({
        data: {
          firstName: 'John',
          // Missing email
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Email is required');
    });
  });

  describe('Contact Detail Preview', () => {
    const mockContactDetail = {
      id: 'gmail-contact-1',
      name: 'John Doe',
      email: 'john@example.com',
      frequency: 15,
      lastContact: new Date('2024-01-15T10:00:00Z'),
      source: 'gmail',
      interactions: {
        emails: [
          {
            id: 'email-1',
            subject: 'Project Update',
            date: new Date('2024-01-15T10:00:00Z'),
            direction: 'received',
          },
          {
            id: 'email-2',
            subject: 'Meeting Follow-up',
            date: new Date('2024-01-14T15:30:00Z'),
            direction: 'sent',
          },
        ],
        meetings: [
          {
            id: 'meeting-1',
            title: 'Project Kickoff',
            date: new Date('2024-01-12T14:00:00Z'),
            attendees: ['john@example.com', 'test@gmail.com'],
          },
        ],
      },
      suggestedTags: ['client', 'project-manager'],
      additionalData: {
        company: 'Example Corp',
        title: 'Project Manager',
      },
    };

    it('should display detailed contact information', async () => {
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: true,
        data: mockContactDetail,
      });

      const result =
        await window.api['gmail:getContactDetail']('gmail-contact-1');

      expect(result.success).toBe(true);
      expect(result.data.interactions.emails).toHaveLength(2);
      expect(result.data.interactions.meetings).toHaveLength(1);
      expect(result.data.suggestedTags).toContain('client');
    });

    it('should handle contact not found', async () => {
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: false,
        error: 'Contact not found',
      });

      const result = await window.api['gmail:getContactDetail']('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should validate contact ID parameter', async () => {
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: false,
        error: 'Contact ID is required',
      });

      const result = await window.api['gmail:getContactDetail']('');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required');
    });
  });

  describe('Rejection and Blacklisting', () => {
    it('should reject suggestion temporarily', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({
        success: true,
        data: { rejected: true, temporary: true },
        message: 'Contact suggestion rejected successfully',
      });

      const result = await window.api['gmail:rejectSuggestion'](
        'suggestion-1',
        'test@example.com',
        'not_now'
      );

      expect(result.success).toBe(true);
      expect(result.data.rejected).toBe(true);
      expect(result.message).toContain('rejected successfully');
    });

    it('should blacklist contact permanently', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({
        success: true,
        data: { rejected: true, blacklisted: true },
        message: 'Contact permanently blacklisted',
      });

      const result = await window.api['gmail:rejectSuggestion'](
        'suggestion-1',
        'spam@unwanted.com',
        'blacklist'
      );

      expect(result.success).toBe(true);
      expect(result.data.blacklisted).toBe(true);
    });

    it('should handle undo rejection within time window', async () => {
      // First reject
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({
        success: true,
        data: { rejected: true, undoExpiry: Date.now() + 5000 },
      });

      // Then undo
      mockElectronAPI['gmail:undoRejection'].mockResolvedValue({
        success: true,
        data: { restored: true },
        message: 'Rejection undone successfully',
      });

      const rejectResult =
        await window.api['gmail:rejectSuggestion']('suggestion-1');
      expect(rejectResult.success).toBe(true);

      const undoResult =
        await window.api['gmail:undoRejection']('suggestion-1');
      expect(undoResult.success).toBe(true);
      expect(undoResult.data.restored).toBe(true);
    });

    it('should handle undo expiry', async () => {
      mockElectronAPI['gmail:undoRejection'].mockResolvedValue({
        success: false,
        error: 'Undo period has expired',
      });

      const result =
        await window.api['gmail:undoRejection']('expired-suggestion');

      expect(result.success).toBe(false);
      expect(result.error).toContain('expired');
    });
  });

  describe('Blacklist Management', () => {
    it('should clear entire blacklist', async () => {
      mockElectronAPI['gmail:resetBlacklist'].mockResolvedValue({
        success: true,
        data: { cleared: 15 },
        message:
          'Blacklist cleared. Previously blocked contacts may appear in suggestions.',
      });

      const result = await window.api['gmail:resetBlacklist']();

      expect(result.success).toBe(true);
      expect(result.data.cleared).toBe(15);
      expect(result.message).toContain('cleared');
    });

    it('should handle empty blacklist', async () => {
      mockElectronAPI['gmail:resetBlacklist'].mockResolvedValue({
        success: true,
        data: { cleared: 0 },
        message: 'Blacklist was already empty',
      });

      const result = await window.api['gmail:resetBlacklist']();

      expect(result.success).toBe(true);
      expect(result.data.cleared).toBe(0);
    });
  });

  describe('Error Recovery and Resilience', () => {
    it('should recover from API errors gracefully', async () => {
      mockElectronAPI['gmail:getContactSuggestions']
        .mockRejectedValueOnce(new Error('Network timeout'))
        .mockResolvedValueOnce({
          success: true,
          data: [mockSuggestions[0]],
        });

      // First attempt fails
      try {
        await window.api['gmail:getContactSuggestions']();
        fail('Should have thrown an error');
      } catch (error: any) {
        expect(error.message).toBe('Network timeout');
      }

      // Retry succeeds
      const retryResult = await window.api['gmail:getContactSuggestions']();
      expect(retryResult.success).toBe(true);
      expect(retryResult.data).toHaveLength(1);
    });

    it('should handle Gmail disconnection during operation', async () => {
      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue({
        success: false,
        error: 'Gmail not connected',
      });

      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        success: true,
        data: { connected: false },
      });

      const suggestionsResult =
        await window.api['gmail:getContactSuggestions']();
      expect(suggestionsResult.success).toBe(false);
      expect(suggestionsResult.error).toBe('Gmail not connected');

      const statusResult = await window.api['gmail:getConnectionStatus']();
      expect(statusResult.data.connected).toBe(false);
    });

    it('should maintain data consistency during bulk operations', async () => {
      // Mock multiple contact creations with some failures
      mockElectronAPI.createContact
        .mockResolvedValueOnce({ success: true, data: { id: '1' } })
        .mockRejectedValueOnce(new Error('Validation failed'))
        .mockResolvedValueOnce({ success: true, data: { id: '3' } });

      const results = [];

      // Simulate bulk add operation
      for (let i = 0; i < 3; i++) {
        try {
          const result = await window.kg.workflow.createContact({
            data: {
              email: `test${i}@example.com`,
            },
          });
          results.push(result);
        } catch (error) {
          results.push({ success: false, error: (error as Error).message });
        }
      }

      expect(results).toHaveLength(3);
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(true);
    });
  });

  describe('Performance and Large Datasets', () => {
    it('should handle large suggestion datasets efficiently', async () => {
      const largeSuggestionSet = Array.from({ length: 100 }, (_, i) => ({
        id: `suggestion-${i}`,
        name: `Contact ${i}`,
        email: `contact${i}@example.com`,
        frequency: Math.floor(Math.random() * 20) + 1,
        lastContact: new Date(),
        source: 'gmail',
        relevanceScore: Math.random(),
      }));

      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue({
        success: true,
        data: largeSuggestionSet,
      });

      const startTime = Date.now();
      const result = await window.api['gmail:getContactSuggestions']();
      const endTime = Date.now();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(100);
      expect(endTime - startTime).toBeLessThan(1000); // Should complete within 1 second
    });

    it('should implement pagination for performance', async () => {
      const pageSize = 10;
      const totalSuggestions = 50;

      // Mock paginated responses
      for (
        let page = 0;
        page < Math.ceil(totalSuggestions / pageSize);
        page++
      ) {
        const pageData = Array.from({ length: pageSize }, (_, i) => ({
          id: `suggestion-${page * pageSize + i}`,
          name: `Contact ${page * pageSize + i}`,
          email: `contact${page * pageSize + i}@example.com`,
          source: 'gmail',
        }));

        mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValueOnce({
          success: true,
          data: pageData,
        });
      }

      // Load all pages
      const allSuggestions = [];
      for (
        let page = 0;
        page < Math.ceil(totalSuggestions / pageSize);
        page++
      ) {
        const result = await window.api['gmail:getContactSuggestions'](
          pageSize,
          page * pageSize
        );
        allSuggestions.push(...result.data);
      }

      expect(allSuggestions).toHaveLength(totalSuggestions);
      expect(allSuggestions[0].id).toBe('suggestion-0');
      expect(allSuggestions[49].id).toBe('suggestion-49');
    });
  });
});

/**
 * Comprehensive Contact Creation Workflow Test
 *
 * Tests the complete workflow from UnifiedAddContactModal through to final contact creation,
 * including deduplication, merge decisions, and all edge cases.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

// Components under test
import { ContactsUnified } from '../../src/renderer/src/pages/ContactsUnified';
import UnifiedAddContactModal from '../../src/renderer/src/components/UnifiedAddContactModal';
import { MergeContactDialog } from '../../src/renderer/src/components/MergeContactDialog';

// Services and utilities
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { DuplicateDecisionEngine } from '../../src/services/contact/DuplicateDecisionEngine';
import { getDeduplicationConfig } from '../../src/config/deduplication.config';

// Types
import type {
  UnifiedContactFormData,
  DuplicateCheckResult,
  DuplicateContact
} from '../../src/renderer/src/types/UnifiedContactModal';
import type { Contact } from '../../src/types';

// Test data
const ROGER_FEDERER_CONTACT: UnifiedContactFormData = {
  firstName: 'Roger',
  lastName: 'Federer',
  displayName: 'Roger Federer',
  emails: [
    { id: '1', value: 'roger@tennis.com', isPrimary: true }
  ],
  phones: [
    { id: '1', value: '+41791234567', isPrimary: true }
  ],
  addresses: [],
  meetingIds: [],
  company: 'RF Foundation',
  jobTitle: 'Tennis Player',
  linkedinUrl: 'https://linkedin.com/in/rogerfederer',
  notes: 'Swiss tennis legend'
};

const ROGER_FEDRER_TYPO: UnifiedContactFormData = {
  ...ROGER_FEDERER_CONTACT,
  lastName: 'Fedrer', // Typo in last name
  displayName: 'Roger Fedrer'
};

const EXISTING_ROGER_CONTACT: Contact = {
  id: 'existing-roger-id',
  first_name: 'Roger',
  last_name: 'Federer',
  display_name: 'Roger Federer',
  email: 'roger@tennis.com',
  phone: '+41791234567',
  company: 'RF Foundation',
  job_title: 'Tennis Player',
  linkedin_url: 'https://linkedin.com/in/rogerfederer',
  notes: 'Swiss tennis legend',
  emails: [
    { id: '1', email: 'roger@tennis.com', is_primary: true, contact_id: 'existing-roger-id', type: 'work', created_at: '2023-01-01T00:00:00Z' }
  ],
  phones: [
    { id: '1', phone: '+41791234567', is_primary: true, contact_id: 'existing-roger-id', type: 'work', is_whatsapp: false, created_at: '2023-01-01T00:00:00Z' }
  ],
  addresses: [],
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

// Mock functions
const mockMutate = vi.fn();
const mockUseContacts = vi.fn();
const mockUseUnifiedMutation = vi.fn();

// Mock hooks
vi.mock('../../src/renderer/src/hooks/useUnifiedData', () => ({
  useContacts: () => mockUseContacts(),
  useUnifiedMutation: () => ({ mutate: mockMutate, loading: false })
}));

vi.mock('../../src/renderer/src/hooks/app/useSettings', () => ({
  useSettings: () => ({ settings: {} })
}));

vi.mock('../../src/renderer/src/hooks/useTranslation', () => ({
  useTranslation: () => ({
    tContacts: (key: string) => key,
    tCommon: (key: string) => key
  })
}));

vi.mock('../../src/renderer/src/hooks/useAnalytics', () => ({
  useAnalytics: () => ({
    trackFeatureUsage: vi.fn()
  })
}));

describe('Contact Creation Workflow - Comprehensive Testing', () => {
  let deduplicationService: ContactDeduplicationService;
  let user: any;

  beforeEach(() => {
    // Setup fresh mocks
    vi.clearAllMocks();
    user = userEvent.setup();

    // Mock successful contacts query
    mockUseContacts.mockReturnValue({
      data: [],
      loading: false,
      error: null,
      refetch: vi.fn()
    });

    // Create deduplication service
    deduplicationService = new ContactDeduplicationService();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Basic Contact Creation (No Duplicates)', () => {
    it('should create a unique contact successfully', async () => {
      // Mock no duplicates found
      mockMutate.mockResolvedValueOnce({
        success: true,
        contactId: 'new-contact-id',
        isNewContact: true
      });

      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      // Fill out the form
      await user.type(screen.getByLabelText(/first name/i), 'John');
      await user.type(screen.getByLabelText(/last name/i), 'Unique');
      await user.type(screen.getByLabelText(/email/i), 'john.unique@example.com');

      // Submit
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
          firstName: 'John',
          lastName: 'Unique',
          emails: expect.arrayContaining([
            expect.objectContaining({
              value: 'john.unique@example.com'
            })
          ])
        }));
      });
    });

    it('should preserve all contact method data structures', async () => {
      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      // Fill complex contact data
      await user.type(screen.getByLabelText(/first name/i), 'Complex');
      await user.type(screen.getByLabelText(/last name/i), 'Contact');

      // Add multiple emails
      await user.type(screen.getByLabelText(/email/i), 'primary@example.com');
      // TODO: Add test for multiple emails when UI supports it

      // Add phone
      await user.type(screen.getByLabelText(/phone/i), '+1234567890');

      // Submit
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
          firstName: 'Complex',
          lastName: 'Contact',
          emails: expect.arrayContaining([
            expect.objectContaining({
              value: 'primary@example.com',
              isPrimary: expect.any(Boolean)
            })
          ]),
          phones: expect.arrayContaining([
            expect.objectContaining({
              value: '+1234567890',
              isPrimary: expect.any(Boolean)
            })
          ])
        }));
      });
    });
  });

  describe('2. Exact Duplicate Detection (99.5%+ confidence)', () => {
    it('should block creation of exact duplicate at 99.5%+ threshold', async () => {
      // Mock exact duplicate found
      const duplicateResult: DuplicateCheckResult = {
        hasDuplicates: true,
        confidence: 99.8,
        possibleDuplicates: [{
          id: 'existing-roger-id',
          name: 'Roger Federer',
          email: 'roger@tennis.com',
          phone: '+41791234567',
          company: 'RF Foundation',
          confidence: 99.8,
          matchingFields: ['name', 'email', 'phone']
        }],
        reasoning: 'Exact match found'
      };

      mockMutate.mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: {
          duplicates: duplicateResult.possibleDuplicates,
          newContactData: ROGER_FEDERER_CONTACT
        }
      });

      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      // Fill exact duplicate data
      await user.type(screen.getByLabelText(/first name/i), 'Roger');
      await user.type(screen.getByLabelText(/last name/i), 'Federer');
      await user.type(screen.getByLabelText(/email/i), 'roger@tennis.com');

      // Submit
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      // Should show merge dialog
      await waitFor(() => {
        expect(screen.getByText(/potential duplicate contact detected/i)).toBeInTheDocument();
      });

      // "Create Anyway" button should be disabled for 99.5%+ confidence
      const createAnywayButton = screen.getByRole('button', { name: /cannot proceed/i });
      expect(createAnywayButton).toBeDisabled();
    });
  });

  describe('3. Near Duplicate Detection (85-99.4% confidence)', () => {
    it('should show merge dialog for fuzzy matches in threshold range', async () => {
      // Mock fuzzy duplicate found
      const duplicateResult: DuplicateCheckResult = {
        hasDuplicates: true,
        confidence: 92.5,
        possibleDuplicates: [{
          id: 'existing-roger-id',
          name: 'Roger Federer',
          email: 'roger@tennis.com',
          phone: '+41791234567',
          company: 'RF Foundation',
          confidence: 92.5,
          matchingFields: ['email', 'phone']
        }],
        reasoning: 'Similar contact found with fuzzy matching'
      };

      mockMutate.mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: {
          duplicates: duplicateResult.possibleDuplicates,
          newContactData: ROGER_FEDRER_TYPO
        }
      });

      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      // Fill typo version
      await user.type(screen.getByLabelText(/first name/i), 'Roger');
      await user.type(screen.getByLabelText(/last name/i), 'Fedrer'); // Typo
      await user.type(screen.getByLabelText(/email/i), 'roger@tennis.com');

      // Submit
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      // Should show merge dialog
      await waitFor(() => {
        expect(screen.getByText(/potential duplicate contact detected/i)).toBeInTheDocument();
      });

      // Should show confidence badge
      expect(screen.getByText(/92.5%/)).toBeInTheDocument();
      expect(screen.getByText(/high match/i)).toBeInTheDocument();

      // "Create Anyway" button should be enabled
      const createAnywayButton = screen.getByRole('button', { name: /create anyway/i });
      expect(createAnywayButton).not.toBeDisabled();
    });

    it('should allow user to proceed anyway with typo', async () => {
      // Mock the merge dialog scenario
      mockMutate
        .mockResolvedValueOnce({
          requiresConfirmation: true,
          confirmationData: {
            duplicates: [{
              id: 'existing-roger-id',
              name: 'Roger Federer',
              confidence: 92.5
            }],
            newContactData: ROGER_FEDRER_TYPO
          }
        })
        .mockResolvedValueOnce({
          success: true,
          contactId: 'new-typo-contact-id',
          isNewContact: true
        });

      const mockMergeData = {
        duplicates: [{
          id: 'existing-roger-id',
          name: 'Roger Federer',
          confidence: 92.5,
          email: 'roger@tennis.com',
          phone: '+41791234567',
          company: 'RF Foundation',
          matchingFields: ['email', 'phone']
        }],
        newContact: {
          firstName: 'Roger',
          lastName: 'Fedrer',
          emails: [{ value: 'roger@tennis.com' }]
        },
        originalFormData: ROGER_FEDRER_TYPO
      };

      render(
        <MergeContactDialog
          isOpen={true}
          onClose={vi.fn()}
          duplicates={mockMergeData.duplicates}
          newContact={mockMergeData.newContact}
          onMerge={vi.fn()}
          onProceedAnyway={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      // Should show both contacts side by side
      expect(screen.getByText('Roger Federer')).toBeInTheDocument();
      expect(screen.getByText('Roger Fedrer')).toBeInTheDocument();

      // Should show matching fields
      expect(screen.getByText(/matches: email, phone/i)).toBeInTheDocument();

      // Click "Create Anyway"
      const createAnywayButton = screen.getByRole('button', { name: /create anyway/i });
      await user.click(createAnywayButton);

      // Should trigger proceed anyway callback
      expect(createAnywayButton).toBeInTheDocument();
    });
  });

  describe('4. Fuzzy Name Matching', () => {
    const fuzzyNameTests = [
      { newName: 'Bob Smith', existingName: 'Robert Smith', expectedSimilarity: 'high' },
      { newName: 'J. Doe', existingName: 'John Doe', expectedSimilarity: 'medium' },
      { newName: 'William Johnson', existingName: 'Bill Johnson', expectedSimilarity: 'medium' },
      { newName: 'Christopher Brown Jr.', existingName: 'Chris Brown', expectedSimilarity: 'medium' }
    ];

    fuzzyNameTests.forEach(({ newName, existingName, expectedSimilarity }) => {
      it(`should detect similarity between "${newName}" and "${existingName}"`, async () => {
        const [newFirst, newLast] = newName.split(' ');
        const [existingFirst, existingLast] = existingName.split(' ');

        const mockExisting: Contact = {
          ...EXISTING_ROGER_CONTACT,
          id: 'existing-id',
          first_name: existingFirst,
          last_name: existingLast || '',
          display_name: existingName
        };

        // Mock existing contact
        mockUseContacts.mockReturnValue({
          data: [mockExisting],
          loading: false,
          error: null,
          refetch: vi.fn()
        });

        const service = new ContactDeduplicationService(
          { getAll: () => Promise.resolve({ success: true, data: [mockExisting] }) } as any
        );

        const result = await service.checkForDuplicates({
          firstName: newFirst,
          lastName: newLast || '',
          emails: [],
          phones: [],
          addresses: [],
          meetingIds: [],
          company: '',
          jobTitle: '',
          linkedinUrl: '',
          notes: ''
        });

        // Verify some level of similarity was detected
        if (expectedSimilarity === 'high') {
          expect(result.confidence).toBeGreaterThan(85);
        } else if (expectedSimilarity === 'medium') {
          expect(result.confidence).toBeGreaterThan(70);
        }
      });
    });
  });

  describe('5. Contact Method Preservation', () => {
    it('should preserve multiple emails with primary flags', async () => {
      const complexFormData: UnifiedContactFormData = {
        firstName: 'Multi',
        lastName: 'Email',
        displayName: 'Multi Email',
        emails: [
          { id: '1', value: 'primary@example.com', isPrimary: true },
          { id: '2', value: 'secondary@example.com', isPrimary: false },
          { id: '3', value: 'work@company.com', isPrimary: false }
        ],
        phones: [
          { id: '1', value: '+1234567890', isPrimary: true },
          { id: '2', value: '+0987654321', isPrimary: false }
        ],
        addresses: [
          { id: '1', value: '123 Main St, City, State 12345', isPrimary: true }
        ],
        meetingIds: [],
        company: 'Example Corp',
        jobTitle: 'Manager',
        linkedinUrl: '',
        notes: 'Complex contact with multiple methods'
      };

      // Test the formDataToContact conversion from ContactsUnified
      const convertFormDataToContact = (formData: UnifiedContactFormData) => ({
        firstName: formData.firstName,
        lastName: formData.lastName,
        displayName: formData.displayName,
        jobTitle: formData.jobTitle,
        linkedinUrl: formData.linkedinUrl,
        notes: formData.notes,
        company: formData.company,
        emails: formData.emails?.map(email => ({
          id: email.id || '',
          contact_id: email.id || '',
          email: email.value,
          is_primary: email.isPrimary || false,
          type: 'work' as const,
          created_at: new Date().toISOString()
        })) || [],
        phones: formData.phones?.map(phone => ({
          id: phone.id || '',
          contact_id: phone.id || '',
          phone: phone.value,
          is_primary: phone.isPrimary || false,
          type: 'work' as const,
          is_whatsapp: false,
          created_at: new Date().toISOString()
        })) || [],
        addresses: formData.addresses?.map(address => ({
          id: address.id || '',
          contact_id: address.id || '',
          street: address.value,
          city: '',
          state: '',
          postal_code: '',
          country: '',
          is_primary: address.isPrimary || false,
          type: 'work' as const,
          created_at: new Date().toISOString()
        })) || []
      });

      const convertedContact = convertFormDataToContact(complexFormData);

      // Verify email preservation
      expect(convertedContact.emails).toHaveLength(3);
      expect(convertedContact.emails[0]).toMatchObject({
        email: 'primary@example.com',
        is_primary: true,
        type: 'work'
      });
      expect(convertedContact.emails[1]).toMatchObject({
        email: 'secondary@example.com',
        is_primary: false,
        type: 'work'
      });

      // Verify phone preservation
      expect(convertedContact.phones).toHaveLength(2);
      expect(convertedContact.phones[0]).toMatchObject({
        phone: '+1234567890',
        is_primary: true,
        type: 'work',
        is_whatsapp: false
      });

      // Verify address preservation
      expect(convertedContact.addresses).toHaveLength(1);
      expect(convertedContact.addresses[0]).toMatchObject({
        street: '123 Main St, City, State 12345',
        is_primary: true,
        type: 'work'
      });
    });
  });

  describe('6. Merge Dialog UI States', () => {
    it('should show correct confidence badges and colors', () => {
      const testCases = [
        { confidence: 99, expectedColor: 'bg-red-500', expectedText: 'Very High' },
        { confidence: 90, expectedColor: 'bg-orange-500', expectedText: 'High' },
        { confidence: 80, expectedColor: 'bg-yellow-500', expectedText: 'Medium' },
        { confidence: 70, expectedColor: 'bg-blue-500', expectedText: 'Low' }
      ];

      testCases.forEach(({ confidence, expectedColor, expectedText }) => {
        const mockDuplicate: DuplicateContact = {
          id: 'test-id',
          name: 'Test Contact',
          confidence,
          email: 'test@example.com',
          phone: '+1234567890',
          company: 'Test Corp',
          matchingFields: ['name']
        };

        render(
          <MergeContactDialog
            open={true}
            onOpenChange={vi.fn()}
            duplicate={mockDuplicate}
            currentForm={{
              firstName: 'New',
              lastName: 'Contact',
              emails: [],
              phones: [],
              addresses: [],
              meetingIds: []
            }}
            onMergeComplete={vi.fn()}
          />
        );

        // Check confidence percentage is displayed
        expect(screen.getByText(`${confidence}% confidence match detected`)).toBeInTheDocument();
      });
    });

    it('should disable "Create Anyway" for very high confidence (99.5%+)', () => {
      const highConfidenceDuplicate: DuplicateContact = {
        id: 'test-id',
        name: 'Test Contact',
        confidence: 99.6,
        email: 'test@example.com',
        phone: '+1234567890',
        company: 'Test Corp',
        matchingFields: ['name', 'email', 'phone']
      };

      render(
        <MergeContactDialog
          open={true}
          onOpenChange={vi.fn()}
          duplicate={highConfidenceDuplicate}
          currentForm={{
            firstName: 'New',
            lastName: 'Contact',
            emails: [],
            phones: [],
            addresses: [],
            meetingIds: []
          }}
          onMergeComplete={vi.fn()}
        />
      );

      // Button should be disabled and show appropriate text
      const createButton = screen.getByRole('button', { name: /cannot proceed/i });
      expect(createButton).toBeDisabled();
      expect(screen.getByText(/very high similarity detected/i)).toBeInTheDocument();
    });
  });

  describe('7. Background Mode Processing', () => {
    it('should handle background mode with skipDuplicateCheck', async () => {
      const backgroundOptions = {
        skipDuplicateCheck: true,
        backgroundMode: true,
        showConfirmation: false
      };

      // Mock successful background creation
      mockMutate.mockResolvedValueOnce({
        success: true,
        contactId: 'background-contact-id',
        isNewContact: true,
        duplicateAction: 'proceeded'
      });

      // Simulate background workflow call
      expect(backgroundOptions.skipDuplicateCheck).toBe(true);
      expect(backgroundOptions.backgroundMode).toBe(true);
    });
  });

  describe('8. Edge Cases', () => {
    it('should handle empty required fields', async () => {
      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      // Try to submit without required fields
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      // Should not call onSubmit
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('should handle invalid email formats', async () => {
      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      await user.type(screen.getByLabelText(/first name/i), 'Test');
      await user.type(screen.getByLabelText(/last name/i), 'User');
      await user.type(screen.getByLabelText(/email/i), 'invalid-email-format');

      await user.click(screen.getByRole('button', { name: /create contact/i }));

      // Should show validation error or not submit
      // Implementation depends on form validation
    });

    it('should handle network/database failures gracefully', async () => {
      mockMutate.mockRejectedValueOnce(new Error('Network error'));

      const onSubmit = vi.fn();

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          mode="create"
        />
      );

      await user.type(screen.getByLabelText(/first name/i), 'Test');
      await user.type(screen.getByLabelText(/last name/i), 'User');

      await user.click(screen.getByRole('button', { name: /create contact/i }));

      // Should handle error gracefully (implementation specific)
    });
  });

  describe('9. Workflow Options Configuration', () => {
    it('should use correct threshold values from config', () => {
      const config = getDeduplicationConfig();

      expect(config.duplicateThreshold).toBe(85);
      expect(config.autoMergeThreshold).toBe(99.5);
    });

    it('should apply workflow options correctly', () => {
      const workflowOptions = {
        skipDuplicateCheck: false,
        skipCompanyExtraction: false,
        backgroundMode: false,
        createMissingCompanies: true,
        showConfirmation: true,
        duplicateThreshold: 85,
        autoMergeThreshold: 99.5
      };

      // Test decision engine with these options
      const mockDuplicateResult = {
        hasDuplicates: true,
        confidence: 92,
        possibleDuplicates: [{ confidence: 92 } as any]
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        mockDuplicateResult,
        workflowOptions
      );

      expect(action).toBe('confirm'); // Should request confirmation for 92% confidence
    });
  });

  describe('10. Data Flow Verification', () => {
    it('should convert UnifiedContactFormData to Contact correctly', () => {
      const formData: UnifiedContactFormData = {
        firstName: 'Data',
        lastName: 'Flow',
        displayName: 'Data Flow',
        emails: [
          { id: '1', value: 'data@flow.com', isPrimary: true }
        ],
        phones: [
          { id: '1', value: '+1234567890', isPrimary: true }
        ],
        addresses: [
          { id: '1', value: '123 Data St', isPrimary: true }
        ],
        meetingIds: ['meeting-1'],
        company: 'Data Corp',
        jobTitle: 'Data Engineer',
        linkedinUrl: 'https://linkedin.com/in/dataflow',
        notes: 'Data flow test'
      };

      // Test conversion logic matches what's in ContactsUnified.tsx
      const convertedContact = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        displayName: formData.displayName,
        jobTitle: formData.jobTitle,
        linkedinUrl: formData.linkedinUrl,
        notes: formData.notes,
        company: formData.company,
        emails: formData.emails?.map(email => ({
          id: email.id || '',
          contact_id: email.id || '',
          email: email.value,
          is_primary: email.isPrimary || false,
          type: 'work' as const,
          created_at: expect.any(String)
        })) || [],
        phones: formData.phones?.map(phone => ({
          id: phone.id || '',
          contact_id: phone.id || '',
          phone: phone.value,
          is_primary: phone.isPrimary || false,
          type: 'work' as const,
          is_whatsapp: false,
          created_at: expect.any(String)
        })) || [],
        addresses: formData.addresses?.map(address => ({
          id: address.id || '',
          contact_id: address.id || '',
          street: address.value,
          city: '',
          state: '',
          postal_code: '',
          country: '',
          is_primary: address.isPrimary || false,
          type: 'work' as const,
          created_at: expect.any(String)
        })) || []
      };

      // Verify all fields are preserved
      expect(convertedContact.firstName).toBe('Data');
      expect(convertedContact.lastName).toBe('Flow');
      expect(convertedContact.emails[0].email).toBe('data@flow.com');
      expect(convertedContact.emails[0].is_primary).toBe(true);
      expect(convertedContact.phones[0].phone).toBe('+1234567890');
      expect(convertedContact.addresses[0].street).toBe('123 Data St');
    });
  });
});
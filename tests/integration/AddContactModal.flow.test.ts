/**
 * Add Contact Modal - Integration Flow Tests
 * Based on BDD specification: add-contact-modal-bdd-spec.md
 * 
 * Tests complete workflows and service integrations
 */

import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react-dom/test-utils';
import AddContactModal from '../../../src/renderer/src/components/AddContactModal';
import { ContactService } from '../../../src/services/ContactService';
import { DeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { CompanyAutocompleteService } from '../../../src/services/contact/CompanyAutocompleteService';
import TestDatabaseService from '../utils/TestDatabaseService';

// Mock dependencies
jest.mock('../../../src/utils/logger');
jest.mock('../../../src/services/ContactService');
jest.mock('../../../src/services/contact/ContactDeduplicationService');
jest.mock('../../../src/services/contact/CompanyAutocompleteService');

const mockContactService = ContactService as jest.MockedClass<typeof ContactService>;
const mockDeduplicationService = DeduplicationService as jest.MockedClass<typeof DeduplicationService>;
const mockCompanyService = CompanyAutocompleteService as jest.MockedClass<typeof CompanyAutocompleteService>;

describe('Add Contact Modal - Integration Flow Tests', () => {
  let db: TestDatabaseService;
  let user: ReturnType<typeof userEvent.setup>;

  beforeEach(async () => {
    db = new TestDatabaseService();
    await db.initialize();
    user = userEvent.setup();

    // Setup default mocks
    mockContactService.prototype.create.mockResolvedValue({
      success: true,
      data: { id: 'new-contact-id', firstName: 'John', lastName: 'Smith' }
    });

    mockDeduplicationService.prototype.checkDuplicate.mockResolvedValue({
      isDuplicate: false,
      confidence: 0,
      matches: []
    });

    mockCompanyService.prototype.searchCompanies.mockResolvedValue([
      { id: 'acme-corp', name: 'Acme Corp', domain: 'acme.com', employees: 500 },
      { id: 'acme-industries', name: 'Acme Industries', domain: 'acme-ind.com', employees: 50 }
    ]);
  });

  afterEach(async () => {
    await db.cleanup();
    jest.clearAllMocks();
  });

  describe('Modal Access and States', () => {
    it('should open modal from main navigation in create mode', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('Add New Contact')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Create Contact' })).toBeInTheDocument();
      expect(screen.getByLabelText('First name')).toHaveValue('');
      expect(screen.getByLabelText('Last name')).toHaveValue('');
    });

    it('should open modal with prefilled data from Gmail suggestion', async () => {
      const prefillData = {
        firstName: 'Sarah',
        lastName: 'Chen',
        emails: [{ value: 'sarah.chen@techcorp.com', isPrimary: true }],
        company: 'TechCorp',
        source: 'gmail'
      };

      render(
        <AddContactModal 
          mode="quick-add" 
          isOpen={true} 
          onClose={jest.fn()} 
          prefillData={prefillData}
        />
      );

      expect(screen.getByDisplayValue('Sarah')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Chen')).toBeInTheDocument();
      expect(screen.getByDisplayValue('sarah.chen@techcorp.com')).toBeInTheDocument();
      expect(screen.getByDisplayValue('TechCorp')).toBeInTheDocument();
      expect(screen.getByText('Via Gmail')).toBeInTheDocument();
    });

    it('should focus first name field when modal opens', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await waitFor(() => {
        expect(screen.getByLabelText('First name')).toHaveFocus();
      });
    });
  });

  describe('Core Contact Fields Management', () => {
    it('should enable create button only when required fields are filled', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      const createButton = screen.getByRole('button', { name: 'Create Contact' });
      expect(createButton).toBeDisabled();

      await user.type(screen.getByLabelText('First name'), 'John');
      expect(createButton).toBeDisabled();

      await user.type(screen.getByLabelText('Last name'), 'Smith');
      await waitFor(() => {
        expect(createButton).toBeEnabled();
      });
    });

    it('should validate fields in real-time with proper feedback', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      const emailInput = screen.getByLabelText('Email');
      
      // Type partial email - should not show error
      await user.type(emailInput, 'john@');
      expect(screen.queryByText('Please enter a valid email address')).not.toBeInTheDocument();

      // Complete with invalid email - should show error
      await user.type(emailInput, 'invalid');
      await waitFor(() => {
        expect(screen.getByText('Please enter a valid email address')).toBeInTheDocument();
      });

      // Correct to valid email - error should disappear
      await user.clear(emailInput);
      await user.type(emailInput, 'john@example.com');
      await waitFor(() => {
        expect(screen.queryByText('Please enter a valid email address')).not.toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Valid email' })).toBeInTheDocument();
      });
    });

    it('should extract domain from email for company suggestion', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText('Email'), 'sarah@techcorp.com');
      
      await waitFor(() => {
        const companyField = screen.getByLabelText('Company');
        expect(companyField).toHaveAttribute('placeholder', 'TechCorp suggested from email');
      });
    });
  });

  describe('Multi-Value Fields with Drag and Drop', () => {
    it('should add multiple phone numbers with proper formatting', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      // Add first phone number
      await user.type(screen.getByLabelText('Phone'), '+1-555-0123');
      
      // Add second phone number
      await user.click(screen.getByRole('button', { name: 'Add phone number' }));
      const phoneFields = screen.getAllByLabelText(/Phone/);
      expect(phoneFields).toHaveLength(2);

      await user.type(phoneFields[1], '+44 20 7946 0958');

      await waitFor(() => {
        expect(screen.getByDisplayValue('+1 (555) 012-3123')).toBeInTheDocument();
        expect(screen.getByDisplayValue('+44 20 7946 0958')).toBeInTheDocument();
      });

      // First phone should be marked as primary
      const primaryBadges = screen.getAllByText('Primary');
      expect(primaryBadges).toHaveLength(1);
      expect(primaryBadges[0].closest('[data-field="phone"]')).toContainElement(phoneFields[0]);
    });

    it('should reorder emails and update primary designation', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      // Add multiple emails
      await user.type(screen.getByLabelText('Email'), 'work@company.com');
      await user.click(screen.getByRole('button', { name: 'Add email' }));
      
      const emailFields = screen.getAllByLabelText(/Email/);
      await user.type(emailFields[1], 'personal@gmail.com');

      // Simulate drag and drop reordering
      const dragHandle = screen.getAllByRole('button', { name: /Drag to reorder/ })[1];
      
      await act(async () => {
        fireEvent.dragStart(dragHandle);
        fireEvent.dragOver(emailFields[0]);
        fireEvent.drop(emailFields[0]);
      });

      await waitFor(() => {
        // personal@gmail.com should now be primary
        const primaryBadge = screen.getByText('Primary');
        expect(primaryBadge.closest('[data-field="email"]')).toContainElement(
          screen.getByDisplayValue('personal@gmail.com')
        );
      });

      expect(screen.getByText('personal@gmail.com set as primary')).toBeInTheDocument();
    });

    it('should manage meeting IDs with platform selection', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.click(screen.getByRole('button', { name: 'Add meeting ID' }));
      
      const platformSelect = screen.getByRole('combobox', { name: 'Platform' });
      await user.selectOptions(platformSelect, 'zoom');
      
      const meetingIdInput = screen.getByLabelText('Meeting ID');
      await user.type(meetingIdInput, '123-456-7890');

      await waitFor(() => {
        expect(screen.getByDisplayValue('123-456-7890')).toBeInTheDocument();
        expect(platformSelect).toHaveValue('zoom');
      });

      // Add another meeting ID
      await user.click(screen.getByRole('button', { name: 'Add meeting ID' }));
      const meetingIdFields = screen.getAllByLabelText(/Meeting ID/);
      expect(meetingIdFields).toHaveLength(2);

      // First one should be marked as primary
      expect(screen.getByText('Primary')).toBeInTheDocument();
    });
  });

  describe('Company Autocomplete and Relationships', () => {
    it('should show company autocomplete suggestions', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      const companyField = screen.getByLabelText('Company');
      await user.type(companyField, 'Ac');

      await waitFor(() => {
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
        expect(screen.getByText('acme.com • 500 employees')).toBeInTheDocument();
        expect(screen.getByText('Acme Industries')).toBeInTheDocument();
        expect(screen.getByText('acme-ind.com • 50 employees')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Acme Corp'));
      expect(companyField).toHaveValue('Acme Corp');
    });

    it('should allow creating new company inline', async () => {
      mockCompanyService.prototype.searchCompanies.mockResolvedValue([]);

      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      const companyField = screen.getByLabelText('Company');
      await user.type(companyField, 'NewStartup Inc');

      await waitFor(() => {
        expect(screen.getByText('Create company "NewStartup Inc"')).toBeInTheDocument();
      });

      await user.click(screen.getByText('Create company "NewStartup Inc"'));
      
      await waitFor(() => {
        expect(companyField).toHaveValue('NewStartup Inc');
        expect(screen.getByLabelText('Title at NewStartup Inc')).toBeInTheDocument();
      });

      await user.type(screen.getByLabelText('Title at NewStartup Inc'), 'CTO');
    });
  });

  describe('LLM-Based Deduplication', () => {
    it('should detect exact duplicate and show prevention modal', async () => {
      mockDeduplicationService.prototype.checkDuplicate.mockResolvedValue({
        isDuplicate: true,
        confidence: 100,
        matches: [{
          id: 'existing-contact',
          firstName: 'Jane',
          lastName: 'Doe',
          email: 'jane.doe@example.com',
          matchType: 'exact'
        }]
      });

      const onClose = jest.fn();
      render(<AddContactModal mode="create" isOpen={true} onClose={onClose} />);

      await user.type(screen.getByLabelText('First name'), 'Jane');
      await user.type(screen.getByLabelText('Last name'), 'Doe');
      await user.type(screen.getByLabelText('Email'), 'jane.doe@example.com');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('Duplicate Contact Detected')).toBeInTheDocument();
        expect(screen.getByText('This contact already exists:')).toBeInTheDocument();
        expect(screen.getByText('Jane Doe')).toBeInTheDocument();
        expect(screen.getByText('jane.doe@example.com')).toBeInTheDocument();
      });

      const viewExistingButton = screen.getByRole('button', { name: 'View Existing Contact' });
      await user.click(viewExistingButton);

      expect(onClose).toHaveBeenCalled();
    });

    it('should detect near duplicate and offer merge option', async () => {
      mockDeduplicationService.prototype.checkDuplicate.mockResolvedValue({
        isDuplicate: true,
        confidence: 85,
        matches: [{
          id: 'similar-contact',
          firstName: 'Jonathan',
          lastName: 'Smith',
          email: 'jon@company.com',
          phone: '+1-555-0100',
          matchType: 'similar'
        }]
      });

      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText('First name'), 'Jon');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      await user.type(screen.getByLabelText('Email'), 'jonathan.smith@company.com');
      await user.type(screen.getByLabelText('Phone'), '555.0100');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('Possible Duplicate Detected')).toBeInTheDocument();
        expect(screen.getByText('This might be the same person as:')).toBeInTheDocument();
        expect(screen.getByText('Jonathan Smith (jon@company.com)')).toBeInTheDocument();
        expect(screen.getByText('New information to add:')).toBeInTheDocument();
        expect(screen.getByText('• Email: jonathan.smith@company.com')).toBeInTheDocument();
      });

      expect(screen.getByRole('button', { name: 'Merge Contacts' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Create Separate' })).toBeInTheDocument();
    });

    it('should bypass deduplication when confidence is low', async () => {
      mockDeduplicationService.prototype.checkDuplicate.mockResolvedValue({
        isDuplicate: false,
        confidence: 20,
        matches: []
      });

      const onClose = jest.fn();
      render(<AddContactModal mode="create" isOpen={true} onClose={onClose} />);

      await user.type(screen.getByLabelText('First name'), 'John');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(mockContactService.prototype.create).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
      });

      // Should not show duplicate detection modal
      expect(screen.queryByText('Duplicate Contact Detected')).not.toBeInTheDocument();
    });
  });

  describe('Success and Error Handling', () => {
    it('should show success feedback and close modal on successful creation', async () => {
      const onClose = jest.fn();
      render(<AddContactModal mode="create" isOpen={true} onClose={onClose} />);

      await user.type(screen.getByLabelText('First name'), 'John');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('✓ Contact created successfully')).toBeInTheDocument();
        expect(screen.getByText('John Smith added to contacts')).toBeInTheDocument();
      });

      // Modal should close after success
      await waitFor(() => {
        expect(onClose).toHaveBeenCalled();
      }, { timeout: 1000 });
    });

    it('should handle network errors gracefully', async () => {
      mockContactService.prototype.create.mockRejectedValue(new Error('Network error'));

      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText('First name'), 'John');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('Unable to save contact')).toBeInTheDocument();
        expect(screen.getByText('Please check your connection and try again')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Save Draft' })).toBeInTheDocument();
      });
    });

    it('should support "Add another contact" workflow', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText('First name'), 'John');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      
      // Check "Add another contact"
      await user.click(screen.getByLabelText('Add another contact'));
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('✓ Contact created successfully')).toBeInTheDocument();
      });

      // Modal should remain open but cleared
      await waitFor(() => {
        expect(screen.getByLabelText('First name')).toHaveValue('');
        expect(screen.getByLabelText('Last name')).toHaveValue('');
        expect(screen.getByText('Contact 2 of batch')).toBeInTheDocument();
      });

      // Checkbox should remain checked
      expect(screen.getByLabelText('Add another contact')).toBeChecked();
    });

    it('should show validation summary when multiple errors exist', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      // Fill with invalid data
      await user.type(screen.getByLabelText('Email'), 'invalid-email');
      await user.type(screen.getByLabelText('Phone'), '123');
      await user.type(screen.getByLabelText('LinkedIn URL'), 'not-a-linkedin-url');
      
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(screen.getByText('Please fix 4 errors before saving')).toBeInTheDocument();
        expect(screen.getByText('First name is required')).toBeInTheDocument();
        expect(screen.getByText('Last name is required')).toBeInTheDocument();
        expect(screen.getByText('Invalid email format')).toBeInTheDocument();
        expect(screen.getByText('Invalid phone number')).toBeInTheDocument();
      });

      // Button should animate (shake)
      const createButton = screen.getByRole('button', { name: 'Create Contact' });
      expect(createButton).toHaveClass('animate-shake');
    });
  });

  describe('Performance and Timing', () => {
    it('should complete modal render within 200ms', async () => {
      const startTime = Date.now();
      
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);
      
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });
      
      const renderTime = Date.now() - startTime;
      expect(renderTime).toBeLessThan(200);
    });

    it('should complete validation within 100ms', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      const startTime = Date.now();
      await user.type(screen.getByLabelText('Email'), 'test@example.com');
      
      await waitFor(() => {
        expect(screen.getByRole('img', { name: 'Valid email' })).toBeInTheDocument();
      });
      
      const validationTime = Date.now() - startTime;
      expect(validationTime).toBeLessThan(100);
    });

    it('should complete deduplication check within 500ms', async () => {
      render(<AddContactModal mode="create" isOpen={true} onClose={jest.fn()} />);

      await user.type(screen.getByLabelText('First name'), 'John');
      await user.type(screen.getByLabelText('Last name'), 'Smith');
      
      const startTime = Date.now();
      await user.click(screen.getByRole('button', { name: 'Create Contact' }));

      await waitFor(() => {
        expect(mockDeduplicationService.prototype.checkDuplicate).toHaveBeenCalled();
      });
      
      const deduplicationTime = Date.now() - startTime;
      expect(deduplicationTime).toBeLessThan(500);
    });
  });
});
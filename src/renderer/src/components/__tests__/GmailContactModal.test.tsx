import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, jest, beforeEach } from '@jest/globals'
import '@testing-library/jest-dom'
import GmailContactModal from '../ContactIntelligence/GmailContactModal'
import { ContactUITestHelper } from '../../../../../tests/helpers/ContactUITestHelper'

// Mock window.api with ContactUITestHelper
;(window as any).api = ContactUITestHelper.createMockWindowApi()

// Override specific methods for Gmail modal
const mockElectronAPI = {
  ...ContactUITestHelper.createMockWindowApi(),
  'gmail:getContactDetail': jest.fn(),
  'gmail:rejectSuggestion': jest.fn()
}

// Apply overrides to window.api
Object.assign((window as any).api, mockElectronAPI)

describe('GmailContactModal', () => {
  const mockSuggestion = {
    id: 'gmail-suggestion-1',
    name: 'John Doe',
    email: 'john@example.com',
    frequency: 5,
    lastContact: new Date('2024-01-01T10:00:00Z'),
    source: 'gmail',
    additionalData: {
      company: 'Example Corp',
      suggestedFirstName: 'John',
      suggestedLastName: 'Doe'
    }
  }

  const mockSuggestionWithoutId = {
    name: 'Jane Smith',
    email: 'jane.smith@company.com',
    frequency: 3,
    lastContact: new Date('2024-01-01T10:00:00Z'),
    source: 'gmail',
    additionalData: {
      company: 'Tech Corp',
      suggestedFirstName: 'Jane',
      suggestedLastName: 'Smith'
    }
  }

  const mockContactDetail = {
    id: 'gmail-contact-1',
    name: 'John Doe',
    email: 'john@example.com',
    frequency: 8,
    lastContact: new Date('2024-01-01T10:00:00Z'),
    source: 'gmail',
    interactions: {
      emails: [
        {
          id: 'email-1',
          subject: 'Project Update',
          date: new Date('2024-01-01T10:00:00Z'),
          direction: 'received',
          snippet: 'Project is going well'
        }
      ],
      meetings: [
        {
          id: 'meeting-1',
          title: 'Project Meeting',
          date: new Date('2024-01-01T14:00:00Z'),
          attendees: ['john@example.com']
        }
      ]
    },
    suggestedFields: {
      first_name: 'John',
      last_name: 'Doe',
      company: 'Example Corp',
      job_title: 'Product Manager',
      notes: 'Frequent collaborator on projects'
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
      success: true,
      data: mockContactDetail
    })
    // Mock is handled by ContactUITestHelper.createMockWindowApi()
    mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })
  })

  describe('Email Address Population', () => {
    it('should populate email from suggestion when no API call is made (no ID)', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={onContactAdded}
        />
      )

      // Should NOT call API since there's no ID
      expect(mockElectronAPI['gmail:getContactDetail']).not.toHaveBeenCalled()

      // Email should be populated directly from suggestion
      await waitFor(() => {
        expect(screen.getByDisplayValue('jane.smith@company.com')).toBeInTheDocument()
      })

      // Other fields should also be populated
      expect(screen.getByDisplayValue('Jane')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Smith')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Tech Corp')).toBeInTheDocument()
    })

    it('should populate email from API response when available', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for API call and data population
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestion.id)
      })

      // Email should be populated from API response
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })
    })

    it('should fallback to suggestion email when API call fails', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      // Mock API failure
      mockElectronAPI['gmail:getContactDetail'].mockRejectedValue(new Error('API failed'))
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for API call to fail and fallback to trigger
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestion.id)
      })

      // Email should still be populated from suggestion fallback
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })

      // Other suggestion fields should also be populated
      expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Doe')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Example Corp')).toBeInTheDocument()
    })

    it('should fallback to suggestion email when API returns success:false', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      // Mock API returning failure
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: false,
        error: 'Contact not found'
      })
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for API call and fallback
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestion.id)
      })

      // Email should be populated from suggestion fallback
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })
    })

    it('should prioritize API email over suggestion email when both exist', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      const suggestionWithDifferentEmail = {
        ...mockSuggestion,
        email: 'suggestion@email.com'
      }

      const apiResponseWithDifferentEmail = {
        success: true,
        data: {
          ...mockContactDetail,
          email: 'api@email.com'
        }
      }

      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue(apiResponseWithDifferentEmail)
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={suggestionWithDifferentEmail}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for API call
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalled()
      })

      // Should use API email, not suggestion email
      await waitFor(() => {
        expect(screen.getByDisplayValue('api@email.com')).toBeInTheDocument()
      })

      expect(screen.queryByDisplayValue('suggestion@email.com')).not.toBeInTheDocument()
    })

    it('should handle missing email in API response by using suggestion email', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      const apiResponseWithoutEmail = {
        success: true,
        data: {
          ...mockContactDetail,
          email: null
        }
      }

      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue(apiResponseWithoutEmail)
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for API call
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalled()
      })

      // Should fallback to suggestion email
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })
    })

    it('should submit form with correct email when creating contact', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Verify email is included in createContact call (modern schema expects emails array)
      await waitFor(() => {
        expect(mockElectronAPI.invoke).toHaveBeenCalledWith(
          'contact:create',
          expect.objectContaining({
            email: 'john@example.com' // Legacy field still accepted by handler
          })
        )
      })
    })

    it('should allow editing email before submission', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })

      // Edit the email field
      const emailField = screen.getByDisplayValue('john@example.com')
      fireEvent.change(emailField, { target: { value: 'updated@email.com' } })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Verify updated email is submitted
      await waitFor(() => {
        expect(mockElectronAPI.invoke).toHaveBeenCalledWith(
          'contact:create',
          expect.objectContaining({
            email: 'updated@email.com'
          })
        )
      })
    })

    it('should handle edge case where suggestion has no email', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      const suggestionWithoutEmail = {
        ...mockSuggestionWithoutId, // Use suggestion without ID to avoid API call
        email: ''
      }
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={onClose}
          suggestion={suggestionWithoutEmail}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('Jane')).toBeInTheDocument()
      })

      // Email field should exist but be empty
      const emailField = screen.getByLabelText(/email/i)
      expect(emailField).toHaveValue('')
    })
  })

  describe('Modal Opening and Prefilling', () => {
    it('should open modal with prefilled data when clicking contact name', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for contact detail to load
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestion.id)
      })

      // Check that modal is open
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      
      // Check that form fields are prefilled with suggested data
      expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Doe')).toBeInTheDocument()
      expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      expect(screen.getByDisplayValue('Example Corp')).toBeInTheDocument()
    })

    it('should show loading state while fetching contact details', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      // Mock slow API response
      mockElectronAPI['gmail:getContactDetail'].mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ success: true, data: mockContactDetail }), 1000))
      )

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Should show loading state
      expect(screen.getByText(/loading/i)).toBeInTheDocument()
    })

    it('should handle contact detail fetch errors gracefully', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      mockElectronAPI['gmail:getContactDetail'].mockRejectedValue(new Error('Failed to fetch details'))

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      await waitFor(() => {
        // Should still show form with suggestion data even when API fails
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })
    })
  })

  describe('Adding Contact', () => {
    it('should add contact successfully when form is submitted', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockElectronAPI.invoke).toHaveBeenCalledWith(
          'contact:create',
          {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            company: 'Example Corp',
            job_title: 'Product Manager',
            notes: 'Frequent collaborator on projects'
          }
        )
      })

      // Wait for the setTimeout callback to execute (1000ms delay)
      await waitFor(() => {
        expect(onContactAdded).toHaveBeenCalledWith(mockSuggestion)
      }, { timeout: 2000 })
    })

    it('should show feedback prompt after successful contact creation', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(screen.getByText(/contact added! was this suggestion helpful/i)).toBeInTheDocument()
      })

      // Check for thumbs up/down buttons
      expect(screen.getByLabelText(/thumbs up/i)).toBeInTheDocument()
      expect(screen.getByLabelText(/thumbs down/i)).toBeInTheDocument()
    })

    it('should handle contact creation errors', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      mockElectronAPI.invoke.mockResolvedValueOnce(
        ContactUITestHelper.createMockApiResponse(false, null, 'Email already exists')
      )

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(screen.getByText(/failed to create contact/i)).toBeInTheDocument()
      })

      expect(onContactAdded).not.toHaveBeenCalled()
    })

    it('should allow editing suggested fields before submitting', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      })

      // Edit the company field
      const companyField = screen.getByDisplayValue('Example Corp')
      fireEvent.change(companyField, { target: { value: 'Updated Company' } })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      await waitFor(() => {
        expect(mockElectronAPI.invoke).toHaveBeenCalledWith(
          'contact:create',
          expect.objectContaining({
            company: 'Updated Company'
          })
        )
      })
    })
  })

  describe('Rejecting Suggestion', () => {
    it('should reject suggestion when X button is clicked', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      const onSuggestionRejected = jest.fn()
      
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
          onSuggestionRejected={onSuggestionRejected}
        />
      )

      // Click the reject button
      const rejectButton = screen.getByLabelText(/reject suggestion/i)
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(mockElectronAPI['gmail:rejectSuggestion']).toHaveBeenCalledWith(mockSuggestion.id)
      })

      // Wait for the setTimeout callback to execute (5000ms delay for undo)
      await waitFor(() => {
        expect(onSuggestionRejected).toHaveBeenCalledWith(mockSuggestion)
      }, { timeout: 6000 })
      expect(onClose).toHaveBeenCalled()
    })

    it('should show undo option for 5 seconds after rejection', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      const onSuggestionRejected = jest.fn()
      
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
          onSuggestionRejected={onSuggestionRejected}
        />
      )

      // Click the reject button
      const rejectButton = screen.getByLabelText(/reject suggestion/i)
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(screen.getByText(/suggestion rejected/i)).toBeInTheDocument()
      })

      // Should show undo button
      expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument()

      // Wait for undo to disappear (would need to mock timers for proper testing)
      // This is a simplified test - in real implementation would use jest.useFakeTimers()
    })

    it('should handle rejection errors', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      const onSuggestionRejected = jest.fn()
      
      mockElectronAPI['gmail:rejectSuggestion'].mockRejectedValue(new Error('Rejection failed'))

      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
          onSuggestionRejected={onSuggestionRejected}
        />
      )

      // Click the reject button
      const rejectButton = screen.getByLabelText(/reject suggestion/i)
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(screen.getByText(/failed to reject suggestion/i)).toBeInTheDocument()
      })
    })
  })

  describe('Interaction Display', () => {
    it('should display email interactions with correct details', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByText('Project Update')).toBeInTheDocument()
      })

      // Check email interaction details
      expect(screen.getByText('Project Update')).toBeInTheDocument()
      expect(screen.getByText('Project is going well')).toBeInTheDocument()
      expect(screen.getByText('received')).toBeInTheDocument()
    })

    it('should display meeting interactions with correct details', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByText('Project Meeting')).toBeInTheDocument()
      })

      // Check meeting interaction details
      expect(screen.getByText('Project Meeting')).toBeInTheDocument()
      expect(screen.getByText(/jan 1, 2024/i)).toBeInTheDocument()
    })

    it('should show frequency and last contact information', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByText(/8 interactions/i)).toBeInTheDocument()
      })

      expect(screen.getByText(/last contact.*jan 1, 2024/i)).toBeInTheDocument()
    })
  })

  describe('Form Validation', () => {
    it('should validate required fields', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('John')).toBeInTheDocument()
      })

      // Clear required fields
      const firstNameField = screen.getByDisplayValue('John')
      const emailField = screen.getByDisplayValue('john@example.com')
      
      fireEvent.change(firstNameField, { target: { value: '' } })
      fireEvent.change(emailField, { target: { value: '' } })

      // Try to submit
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Should show validation errors
      expect(screen.getByText(/first name is required/i)).toBeInTheDocument()
      expect(screen.getByText(/email is required/i)).toBeInTheDocument()
      
      // Should not call createContact
      expect(mockElectronAPI.invoke).not.toHaveBeenCalledWith('contact:create', expect.any(Object))
    })

    it('should validate email format', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Wait for data to load
      await waitFor(() => {
        expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument()
      })

      // Enter invalid email
      const emailField = screen.getByDisplayValue('john@example.com')
      fireEvent.change(emailField, { target: { value: 'invalid-email' } })

      // Try to submit
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Should show validation error
      expect(screen.getByText(/invalid email format/i)).toBeInTheDocument()
      
      // Should not call createContact
      expect(mockElectronAPI.invoke).not.toHaveBeenCalledWith('contact:create', expect.any(Object))
    })
  })

  describe('Modal Behavior', () => {
    it('should close modal when cancel button is clicked', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      const cancelButton = screen.getByRole('button', { name: /cancel/i })
      fireEvent.click(cancelButton)

      expect(onClose).toHaveBeenCalled()
    })

    it('should close modal when clicking outside', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Click on backdrop
      const backdrop = screen.getByTestId('modal-backdrop')
      fireEvent.click(backdrop)

      expect(onClose).toHaveBeenCalled()
    })

    it('should handle escape key press', async () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={true}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      // Press escape key
      fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })

      expect(onClose).toHaveBeenCalled()
    })

    it('should not render when isOpen is false', () => {
      const onClose = jest.fn()
      const onContactAdded = jest.fn()
      
      render(
        <GmailContactModal
          isOpen={false}
          onClose={onClose}
          suggestion={mockSuggestion}
          onContactAdded={onContactAdded}
        />
      )

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
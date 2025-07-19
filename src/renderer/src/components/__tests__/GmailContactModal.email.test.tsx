import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, jest, beforeEach } from '@jest/globals'
import '@testing-library/jest-dom'
import GmailContactModal from '../ContactIntelligence/GmailContactModal'

// Mock the electron API
const mockElectronAPI = {
  createContact: jest.fn(),
  'gmail:getContactDetail': jest.fn(),
  'gmail:rejectSuggestion': jest.fn()
}

// Mock window.api
Object.defineProperty(window, 'api', {
  value: mockElectronAPI,
  writable: true
})

describe('GmailContactModal - Email Address Insertion', () => {
  const mockSuggestionWithEmail = {
    id: 'gmail-suggestion-1',
    name: 'John Doe',
    email: 'john.doe@example.com',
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

  const mockContactDetailWithEmail = {
    id: 'gmail-contact-1',
    name: 'John Doe',
    email: 'api.email@example.com', // Different from suggestion to test priority
    frequency: 8,
    lastContact: new Date('2024-01-01T10:00:00Z'),
    source: 'gmail',
    interactions: {
      emails: [],
      meetings: []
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
    mockElectronAPI.createContact.mockResolvedValue({ 
      success: true, 
      data: { id: 'new-contact-1' } 
    })
  })

  describe('Email Population Scenarios', () => {
    it('should populate email directly from suggestion when no ID provided', async () => {
      console.log('🧪 Testing: Direct suggestion email population')
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={jest.fn()}
        />
      )

      // Should NOT call API since there's no ID
      expect(mockElectronAPI['gmail:getContactDetail']).not.toHaveBeenCalled()

      // Email should be populated directly from suggestion
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('jane.smith@company.com')
        expect(emailField).toBeInTheDocument()
        expect(emailField).toHaveAttribute('type', 'email')
      }, { timeout: 3000 })

      console.log('✅ Email populated from suggestion without API call')
    })

    it('should populate email from API response when available', async () => {
      console.log('🧪 Testing: API response email population')
      
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: true,
        data: mockContactDetailWithEmail
      })
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for API call
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestionWithEmail.id)
      })

      // Should use API email (api.email@example.com) not suggestion email (john.doe@example.com)
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('api.email@example.com')
        expect(emailField).toBeInTheDocument()
      }, { timeout: 3000 })

      // Should NOT show suggestion email
      expect(screen.queryByDisplayValue('john.doe@example.com')).not.toBeInTheDocument()
      
      console.log('✅ Email populated from API response')
    })

    it('should fallback to suggestion email when API call fails', async () => {
      console.log('🧪 Testing: API failure fallback to suggestion email')
      
      mockElectronAPI['gmail:getContactDetail'].mockRejectedValue(new Error('API failed'))
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for API call to fail
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestionWithEmail.id)
      })

      // Should fallback to suggestion email
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('john.doe@example.com')
        expect(emailField).toBeInTheDocument()
      }, { timeout: 3000 })

      console.log('✅ Email populated from suggestion fallback after API failure')
    })

    it('should fallback to suggestion email when API returns error', async () => {
      console.log('🧪 Testing: API error response fallback to suggestion email')
      
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue({
        success: false,
        error: 'Contact not found'
      })
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for API call
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalledWith(mockSuggestionWithEmail.id)
      })

      // Should fallback to suggestion email
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('john.doe@example.com')
        expect(emailField).toBeInTheDocument()
      }, { timeout: 3000 })

      console.log('✅ Email populated from suggestion fallback after API error')
    })

    it('should use suggestion email when API response lacks email', async () => {
      console.log('🧪 Testing: API response without email, fallback to suggestion')
      
      const apiResponseWithoutEmail = {
        success: true,
        data: {
          ...mockContactDetailWithEmail,
          email: null
        }
      }
      
      mockElectronAPI['gmail:getContactDetail'].mockResolvedValue(apiResponseWithoutEmail)
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for API call
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactDetail']).toHaveBeenCalled()
      })

      // Should use suggestion email since API didn't provide one
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('john.doe@example.com')
        expect(emailField).toBeInTheDocument()
      }, { timeout: 3000 })

      console.log('✅ Email populated from suggestion when API lacks email')
    })

    it('should handle empty string email gracefully', async () => {
      console.log('🧪 Testing: Empty email handling')
      
      const suggestionWithEmptyEmail = {
        ...mockSuggestionWithEmail,
        email: ''
      }
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={suggestionWithEmptyEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Should still render email field, just empty
      await waitFor(() => {
        const emailField = screen.getByLabelText(/email/i)
        expect(emailField).toBeInTheDocument()
        expect(emailField).toHaveValue('')
      })

      console.log('✅ Empty email handled gracefully')
    })
  })

  describe('Email Field Behavior', () => {
    it('should allow editing the pre-populated email', async () => {
      console.log('🧪 Testing: Email field editing')
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for email to be populated
      await waitFor(() => {
        expect(screen.getByDisplayValue('jane.smith@company.com')).toBeInTheDocument()
      })

      // Edit the email field
      const emailField = screen.getByDisplayValue('jane.smith@company.com')
      fireEvent.change(emailField, { target: { value: 'updated@email.com' } })

      // Verify the change
      expect(emailField).toHaveValue('updated@email.com')
      
      console.log('✅ Email field can be edited')
    })

    it('should validate email format and show error for invalid email', async () => {
      console.log('🧪 Testing: Email validation')
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for email to be populated
      await waitFor(() => {
        expect(screen.getByDisplayValue('jane.smith@company.com')).toBeInTheDocument()
      })

      // Enter invalid email
      const emailField = screen.getByDisplayValue('jane.smith@company.com')
      fireEvent.change(emailField, { target: { value: 'invalid-email-format' } })

      // Try to submit
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Should show validation error
      await waitFor(() => {
        expect(screen.getByText(/invalid email format/i)).toBeInTheDocument()
      })

      // Should not call createContact
      expect(mockElectronAPI.createContact).not.toHaveBeenCalled()
      
      console.log('✅ Email validation works correctly')
    })

    it('should require email field and show error when empty', async () => {
      console.log('🧪 Testing: Email required validation')
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for email to be populated
      await waitFor(() => {
        expect(screen.getByDisplayValue('jane.smith@company.com')).toBeInTheDocument()
      })

      // Clear the email field
      const emailField = screen.getByDisplayValue('jane.smith@company.com')
      fireEvent.change(emailField, { target: { value: '' } })

      // Try to submit
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Should show validation error
      await waitFor(() => {
        expect(screen.getByText(/email is required/i)).toBeInTheDocument()
      })

      // Should not call createContact
      expect(mockElectronAPI.createContact).not.toHaveBeenCalled()
      
      console.log('✅ Email required validation works')
    })

    it('should submit correct email in createContact call', async () => {
      console.log('🧪 Testing: Email submission')
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={mockSuggestionWithoutId}
          onContactAdded={jest.fn()}
        />
      )

      // Wait for form to be populated
      await waitFor(() => {
        expect(screen.getByDisplayValue('jane.smith@company.com')).toBeInTheDocument()
        expect(screen.getByDisplayValue('Jane')).toBeInTheDocument()
      })

      // Submit the form
      const submitButton = screen.getByRole('button', { name: /add contact/i })
      fireEvent.click(submitButton)

      // Verify email is included in createContact call
      await waitFor(() => {
        expect(mockElectronAPI.createContact).toHaveBeenCalledWith(
          expect.objectContaining({
            email: 'jane.smith@company.com',
            first_name: 'Jane',
            last_name: 'Smith',
            company: 'Tech Corp'
          })
        )
      })
      
      console.log('✅ Email submitted correctly in createContact call')
    })
  })

  describe('Edge Cases', () => {
    it('should handle null email in suggestion', async () => {
      console.log('🧪 Testing: Null email handling')
      
      const suggestionWithNullEmail = {
        ...mockSuggestionWithoutId,
        email: null
      }
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={suggestionWithNullEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Should still render email field
      await waitFor(() => {
        const emailField = screen.getByLabelText(/email/i)
        expect(emailField).toBeInTheDocument()
        expect(emailField).toHaveValue('')
      })

      console.log('✅ Null email handled gracefully')
    })

    it('should handle undefined email in suggestion', async () => {
      console.log('🧪 Testing: Undefined email handling')
      
      const suggestionWithUndefinedEmail = {
        ...mockSuggestionWithoutId
      }
      delete suggestionWithUndefinedEmail.email
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={suggestionWithUndefinedEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Should still render email field
      await waitFor(() => {
        const emailField = screen.getByLabelText(/email/i)
        expect(emailField).toBeInTheDocument()
        expect(emailField).toHaveValue('')
      })

      console.log('✅ Undefined email handled gracefully')
    })

    it('should handle special characters in email', async () => {
      console.log('🧪 Testing: Special characters in email')
      
      const suggestionWithSpecialEmail = {
        ...mockSuggestionWithoutId,
        email: 'user+test@sub-domain.example.co.uk'
      }
      
      render(
        <GmailContactModal
          open={true}
          onOpenChange={jest.fn()}
          suggestion={suggestionWithSpecialEmail}
          onContactAdded={jest.fn()}
        />
      )

      // Should handle complex email addresses
      await waitFor(() => {
        const emailField = screen.getByDisplayValue('user+test@sub-domain.example.co.uk')
        expect(emailField).toBeInTheDocument()
      })

      console.log('✅ Complex email addresses handled correctly')
    })
  })
}) 
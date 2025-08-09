import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, jest, beforeEach } from '@jest/globals'
import '@testing-library/jest-dom'
import GmailIntegration from '../GmailIntegration'
import { ContactUITestHelper } from '../../../../../tests/helpers/ContactUITestHelper'

// Mock window.api with ContactUITestHelper
;(window as any).api = ContactUITestHelper.createMockWindowApi()

// Override specific methods for Gmail integration
const mockElectronAPI = {
  ...ContactUITestHelper.createMockWindowApi(),
  'gmail:startOAuth': jest.fn(),
  'gmail:getConnectionStatus': jest.fn(),
  'gmail:disconnect': jest.fn(),
  'gmail:getContactSuggestions': jest.fn(),
  'gmail:getContactDetail': jest.fn(),
  'gmail:rejectSuggestion': jest.fn()
}

// Apply overrides to window.api
Object.assign((window as any).api, mockElectronAPI)

// Mock react-router hooks
const mockNavigate = jest.fn()
jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}))

describe('GmailIntegration', () => {
  const mockSuggestions = [
    {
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
    },
    {
      id: 'gmail-suggestion-2',
      name: 'Jane Smith',
      email: 'jane@company.com',
      frequency: 3,
      lastContact: new Date('2024-01-02T14:00:00Z'),
      source: 'calendar',
      additionalData: {
        company: 'Company Inc',
        suggestedFirstName: 'Jane',
        suggestedLastName: 'Smith'
      }
    }
  ]

  beforeEach(() => {
    jest.clearAllMocks()
    mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
      connected: true,
      email: 'user@example.com'
    })
    mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue(mockSuggestions)
  })

  describe('Gmail Connection Status', () => {
    it('should show connected state when Gmail is connected', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText(/connected as user@example.com/i)).toBeInTheDocument()
      })
    })

    it('should show disconnected state when Gmail is not connected', async () => {
      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        connected: false
      })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText(/not connected/i)).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: /connect gmail/i })).toBeInTheDocument()
    })

    it('should handle OAuth flow when connect button is clicked', async () => {
      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({
        connected: false
      })
      mockElectronAPI['gmail:startOAuth'].mockResolvedValue('OAuth successful')

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /connect gmail/i })).toBeInTheDocument()
      })

      const connectButton = screen.getByRole('button', { name: /connect gmail/i })
      fireEvent.click(connectButton)

      await waitFor(() => {
        expect(mockElectronAPI['gmail:startOAuth']).toHaveBeenCalled()
      })
    })

    it('should handle disconnect when disconnect button is clicked', async () => {
      mockElectronAPI['gmail:disconnect'].mockResolvedValue({ success: true })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /disconnect/i })).toBeInTheDocument()
      })

      const disconnectButton = screen.getByRole('button', { name: /disconnect/i })
      fireEvent.click(disconnectButton)

      await waitFor(() => {
        expect(mockElectronAPI['gmail:disconnect']).toHaveBeenCalled()
      })
    })
  })

  describe('Gmail Suggestions Tab', () => {
    it('should display contact suggestions when Gmail is connected', async () => {
      render(<GmailIntegration />)

      // Wait for suggestions to load
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Check that both suggestions are displayed
      expect(screen.getByText('John Doe')).toBeInTheDocument()
      expect(screen.getByText('jane@company.com')).toBeInTheDocument()
      expect(screen.getByText(/5 emails/i)).toBeInTheDocument()
      expect(screen.getByText(/3 interactions/i)).toBeInTheDocument()
    })

    it('should show loading state while fetching suggestions', async () => {
      // Mock slow API response
      mockElectronAPI['gmail:getContactSuggestions'].mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve(mockSuggestions), 1000))
      )

      render(<GmailIntegration />)

      // Should show loading state
      expect(screen.getByText(/loading suggestions/i)).toBeInTheDocument()
    })

    it('should handle empty suggestions gracefully', async () => {
      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue([])

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText(/no suggestions found/i)).toBeInTheDocument()
      })
    })

    it('should handle suggestions fetch errors', async () => {
      mockElectronAPI['gmail:getContactSuggestions'].mockRejectedValue(new Error('API Error'))

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText(/error loading suggestions/i)).toBeInTheDocument()
      })
    })
  })

  describe('Refreshing Suggestions', () => {
    it('should refresh suggestions when refresh button is clicked', async () => {
      render(<GmailIntegration />)

      // Wait for initial load
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click refresh button
      const refreshButton = screen.getByRole('button', { name: /refresh/i })
      fireEvent.click(refreshButton)

      // Should call API again
      await waitFor(() => {
        expect(mockElectronAPI['gmail:getContactSuggestions']).toHaveBeenCalledTimes(2)
      })
    })

    it('should show loading state during refresh', async () => {
      render(<GmailIntegration />)

      // Wait for initial load
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Mock slow refresh
      mockElectronAPI['gmail:getContactSuggestions'].mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve(mockSuggestions), 1000))
      )

      // Click refresh button
      const refreshButton = screen.getByRole('button', { name: /refresh/i })
      fireEvent.click(refreshButton)

      // Should show loading state
      expect(screen.getByText(/refreshing/i)).toBeInTheDocument()
    })

    it('should exclude contacts already added or blacklisted', async () => {
      const filteredSuggestions = [mockSuggestions[0]] // Only John Doe

      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue(filteredSuggestions)

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Should only show John Doe, not Jane Smith
      expect(screen.queryByText('Jane Smith')).not.toBeInTheDocument()
    })

    it('should show up to 10 suggestions sorted by relevance', async () => {
      const manySuggestions = Array.from({ length: 15 }, (_, i) => ({
        id: `gmail-suggestion-${i}`,
        name: `Contact ${i}`,
        email: `contact${i}@example.com`,
        frequency: 15 - i, // Decreasing frequency
        lastContact: new Date('2024-01-01T10:00:00Z'),
        source: 'gmail',
        additionalData: {
          company: `Company ${i}`,
          suggestedFirstName: `Contact`,
          suggestedLastName: `${i}`
        }
      }))

      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue(manySuggestions)

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('Contact 0')).toBeInTheDocument()
      })

      // Should show only 10 suggestions
      expect(screen.getByText('Contact 0')).toBeInTheDocument()
      expect(screen.getByText('Contact 9')).toBeInTheDocument()
      expect(screen.queryByText('Contact 10')).not.toBeInTheDocument()
    })
  })

  describe('Contact Suggestion Display', () => {
    it('should display name, email, frequency, and last interaction for each suggestion', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Check John Doe details
      expect(screen.getByText('john@example.com')).toBeInTheDocument()
      expect(screen.getByText(/5 emails/i)).toBeInTheDocument()
      expect(screen.getByText(/jan 1, 2024/i)).toBeInTheDocument()

      // Check Jane Smith details
      expect(screen.getByText('jane@company.com')).toBeInTheDocument()
      expect(screen.getByText(/3 interactions/i)).toBeInTheDocument()
      expect(screen.getByText(/jan 2, 2024/i)).toBeInTheDocument()
    })

    it('should distinguish between Gmail and Calendar sources', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Check source indicators
      expect(screen.getByText(/from gmail/i)).toBeInTheDocument()
      expect(screen.getByText(/from calendar/i)).toBeInTheDocument()
    })

    it('should show company information when available', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('Example Corp')).toBeInTheDocument()
      })

      expect(screen.getByText('Company Inc')).toBeInTheDocument()
    })
  })

  describe('Adding Suggested Contacts', () => {
    it('should open contact modal when contact name is clicked', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click on contact name
      const contactName = screen.getByText('John Doe')
      fireEvent.click(contactName)

      // Should open modal
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
    })

    it('should open contact modal when Add button is clicked', async () => {
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click Add button
      const addButton = screen.getAllByRole('button', { name: /add/i })[0]
      fireEvent.click(addButton)

      // Should open modal
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument()
      })
    })

    it('should remove suggestion from list after successful addition', async () => {
      mockElectronAPI.createContact.mockResolvedValue({ success: true, data: { id: 'new-contact' } })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click Add button
      const addButton = screen.getAllByRole('button', { name: /add/i })[0]
      fireEvent.click(addButton)

      // Submit the modal form
      await waitFor(() => {
        const submitButton = screen.getByRole('button', { name: /add contact/i })
        fireEvent.click(submitButton)
      })

      // Should remove John Doe from suggestions
      await waitFor(() => {
        expect(screen.queryByText('John Doe')).not.toBeInTheDocument()
      })

      // Jane Smith should still be there
      expect(screen.getByText('Jane Smith')).toBeInTheDocument()
    })
  })

  describe('Rejecting Suggested Contacts', () => {
    it('should reject contact when X icon is clicked', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click reject button (X icon)
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(mockElectronAPI['gmail:rejectSuggestion']).toHaveBeenCalledWith('gmail-suggestion-1')
      })

      // Should remove suggestion from list
      expect(screen.queryByText('John Doe')).not.toBeInTheDocument()
    })

    it('should show undo option for 5 seconds after rejection', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      // Mock timers for testing timeout
      jest.useFakeTimers()

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click reject button
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      // Should show undo option
      await waitFor(() => {
        expect(screen.getByText(/suggestion dismissed/i)).toBeInTheDocument()
      })

      expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument()

      // Fast forward 5 seconds
      jest.advanceTimersByTime(5000)

      // Undo should disappear
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /undo/i })).not.toBeInTheDocument()
      })

      jest.useRealTimers()
    })

    it('should restore suggestion when undo is clicked', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click reject button
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      // Should show undo option
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument()
      })

      // Click undo
      const undoButton = screen.getByRole('button', { name: /undo/i })
      fireEvent.click(undoButton)

      // Should restore John Doe
      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })
    })

    it('should add contact to local blacklist after rejection', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockResolvedValue({ success: true })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Click reject button
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(mockElectronAPI['gmail:rejectSuggestion']).toHaveBeenCalledWith('gmail-suggestion-1')
      })

      // Refresh suggestions - John Doe should not appear
      const refreshButton = screen.getByRole('button', { name: /refresh/i })
      fireEvent.click(refreshButton)

      // Mock API to return John Doe again, but it should be filtered out
      mockElectronAPI['gmail:getContactSuggestions'].mockResolvedValue(mockSuggestions)

      await waitFor(() => {
        // John Doe should still be filtered out due to blacklist
        expect(screen.queryByText('John Doe')).not.toBeInTheDocument()
      })
    })
  })

  describe('Loading More Suggestions', () => {
    it('should load more suggestions when Load More button is clicked', async () => {
      const initialSuggestions = mockSuggestions.slice(0, 10)
      const moreSuggestions = Array.from({ length: 10 }, (_, i) => ({
        id: `gmail-suggestion-${i + 10}`,
        name: `Contact ${i + 10}`,
        email: `contact${i + 10}@example.com`,
        frequency: 2,
        lastContact: new Date('2024-01-01T10:00:00Z'),
        source: 'gmail',
        additionalData: {
          company: `Company ${i + 10}`,
          suggestedFirstName: `Contact`,
          suggestedLastName: `${i + 10}`
        }
      }))

      mockElectronAPI['gmail:getContactSuggestions']
        .mockResolvedValueOnce(initialSuggestions)
        .mockResolvedValueOnce([...initialSuggestions, ...moreSuggestions])

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Check if Load More button is present
      const loadMoreButton = screen.getByRole('button', { name: /load more/i })
      expect(loadMoreButton).toBeInTheDocument()

      // Click Load More
      fireEvent.click(loadMoreButton)

      // Should append new suggestions
      await waitFor(() => {
        expect(screen.getByText('Contact 10')).toBeInTheDocument()
      })

      // Original suggestions should still be there
      expect(screen.getByText('John Doe')).toBeInTheDocument()
    })

    it('should maintain scroll position when loading more', async () => {
      // Mock scrollTo to track scroll position
      const mockScrollTo = jest.fn()
      Object.defineProperty(window, 'scrollTo', {
        value: mockScrollTo,
        writable: true
      })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Set scroll position
      Object.defineProperty(window, 'scrollY', {
        value: 500,
        writable: true
      })

      // Click Load More
      const loadMoreButton = screen.getByRole('button', { name: /load more/i })
      fireEvent.click(loadMoreButton)

      // Scroll position should be maintained
      expect(mockScrollTo).toHaveBeenCalledWith(0, 500)
    })
  })

  describe('Blacklist Management', () => {
    it('should show Reset Blacklist button when blacklist is not empty', async () => {
      // Simulate having rejected contacts
      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Reject a contact first
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      // Should show Reset Blacklist button
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /reset blacklist/i })).toBeInTheDocument()
      })
    })

    it('should reset blacklist when Reset Blacklist is clicked and confirmed', async () => {
      // Mock confirm dialog
      const mockConfirm = jest.fn().mockReturnValue(true)
      Object.defineProperty(window, 'confirm', {
        value: mockConfirm,
        writable: true
      })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Reject a contact first
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      // Click Reset Blacklist
      const resetButton = screen.getByRole('button', { name: /reset blacklist/i })
      fireEvent.click(resetButton)

      // Should show confirmation
      expect(mockConfirm).toHaveBeenCalledWith(
        expect.stringContaining('Are you sure you want to reset the blacklist?')
      )

      // Should show success message
      await waitFor(() => {
        expect(screen.getByText(/blacklist cleared/i)).toBeInTheDocument()
      })
    })

    it('should not reset blacklist when confirmation is cancelled', async () => {
      // Mock confirm dialog to return false
      const mockConfirm = jest.fn().mockReturnValue(false)
      Object.defineProperty(window, 'confirm', {
        value: mockConfirm,
        writable: true
      })

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      // Reject a contact first
      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      // Click Reset Blacklist
      const resetButton = screen.getByRole('button', { name: /reset blacklist/i })
      fireEvent.click(resetButton)

      // Should not show success message
      expect(screen.queryByText(/blacklist cleared/i)).not.toBeInTheDocument()
    })
  })

  describe('Error Handling', () => {
    it('should handle OAuth errors gracefully', async () => {
      mockElectronAPI['gmail:getConnectionStatus'].mockResolvedValue({ connected: false })
      mockElectronAPI['gmail:startOAuth'].mockRejectedValue(new Error('OAuth failed'))

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /connect gmail/i })).toBeInTheDocument()
      })

      const connectButton = screen.getByRole('button', { name: /connect gmail/i })
      fireEvent.click(connectButton)

      await waitFor(() => {
        expect(screen.getByText(/failed to connect to gmail/i)).toBeInTheDocument()
      })
    })

    it('should handle rejection errors gracefully', async () => {
      mockElectronAPI['gmail:rejectSuggestion'].mockRejectedValue(new Error('Rejection failed'))

      render(<GmailIntegration />)

      await waitFor(() => {
        expect(screen.getByText('John Doe')).toBeInTheDocument()
      })

      const rejectButton = screen.getAllByLabelText(/reject/i)[0]
      fireEvent.click(rejectButton)

      await waitFor(() => {
        expect(screen.getByText(/failed to reject suggestion/i)).toBeInTheDocument()
      })
    })
  })
})
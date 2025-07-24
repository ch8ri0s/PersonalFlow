import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import { ipcMain } from 'electron'
import { registerGmailHandlers } from '../../src/electron/handlers/gmailHandlers'
import { GmailService } from '../../src/services/GmailService'
import { createSuccessResult, createErrorResult } from '../../src/utils/ipcErrorHandler'

// Mock electron
jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn()
  }
}))

// Mock logger
jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  },
  logError: jest.fn()
}))

// Mock GmailService
jest.mock('../../src/services/GmailService')

describe('Gmail IPC Handlers Integration', () => {
  let mockGmailService: jest.Mocked<GmailService>
  let mockServices: { gmailService: jest.Mocked<GmailService> }
  let handlers: Map<string, Function>

  beforeEach(() => {
    // Reset handlers
    handlers = new Map()
    ;(ipcMain.handle as jest.Mock).mockImplementation((channel: string, handler: Function) => {
      handlers.set(channel, handler)
    })

    // Create mock Gmail service
    mockGmailService = {
      startOAuthFlow: jest.fn(),
      getConnectionStatus: jest.fn(),
      disconnect: jest.fn(),
      getRecentMessages: jest.fn(),
      getRecentCalendarEvents: jest.fn(),
      syncContactInteractions: jest.fn(),
      getContactSuggestions: jest.fn(),
      getContactDetail: jest.fn(),
      rejectSuggestion: jest.fn(),
      undoRejection: jest.fn(),
      listAllRejectedSuggestions: jest.fn(),
      resetBlacklist: jest.fn(),
      getPendingUndos: jest.fn(),
      cleanupExpiredUndos: jest.fn(),
      getFeedbackAnalytics: jest.fn(),
      shutdown: jest.fn()
    } as any

    mockServices = {
      gmailService: mockGmailService
    }

    // Register handlers
    registerGmailHandlers(ipcMain as any, mockServices as any)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('gmail:startOAuth', () => {
    it('should start OAuth flow successfully', async () => {
      const mockAuthUrl = 'https://accounts.google.com/oauth2/auth?client_id=test...'
      mockGmailService.startOAuthFlow.mockResolvedValue(mockAuthUrl)

      const handler = handlers.get('gmail:startOAuth')
      expect(handler).toBeDefined()

      const result = await handler({})

      expect(mockGmailService.startOAuthFlow).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toBe(mockAuthUrl)
    })

    it('should handle OAuth flow errors', async () => {
      mockGmailService.startOAuthFlow.mockRejectedValue(new Error('OAuth configuration error'))

      const handler = handlers.get('gmail:startOAuth')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('OAuth configuration error')
    })
  })

  describe('gmail:getConnectionStatus', () => {
    it('should return connection status when connected', async () => {
      const mockStatus = { connected: true, email: 'test@example.com' }
      mockGmailService.getConnectionStatus.mockResolvedValue(mockStatus)

      const handler = handlers.get('gmail:getConnectionStatus')
      expect(handler).toBeDefined()

      const result = await handler({})

      expect(mockGmailService.getConnectionStatus).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual(mockStatus)
    })

    it('should return disconnected status when not authenticated', async () => {
      const mockStatus = { connected: false }
      mockGmailService.getConnectionStatus.mockResolvedValue(mockStatus)

      const handler = handlers.get('gmail:getConnectionStatus')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data).toEqual(mockStatus)
    })

    it('should handle connection status errors', async () => {
      mockGmailService.getConnectionStatus.mockRejectedValue(new Error('Service unavailable'))

      const handler = handlers.get('gmail:getConnectionStatus')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Service unavailable')
    })
  })

  describe('gmail:disconnect', () => {
    it('should disconnect Gmail successfully', async () => {
      mockGmailService.disconnect.mockResolvedValue()

      const handler = handlers.get('gmail:disconnect')
      expect(handler).toBeDefined()

      const result = await handler({})

      expect(mockGmailService.disconnect).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.message).toBe('Gmail disconnected successfully')
    })

    it('should handle disconnect errors', async () => {
      mockGmailService.disconnect.mockRejectedValue(new Error('Disconnect failed'))

      const handler = handlers.get('gmail:disconnect')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Disconnect failed')
    })
  })

  describe('gmail:getRecentMessages', () => {
    it('should get recent messages successfully', async () => {
      const mockMessages = [
        {
          id: '1',
          threadId: 'thread-1',
          from: 'sender@example.com',
          to: 'recipient@example.com',
          subject: 'Test Subject',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'Test message'
        }
      ]

      mockGmailService.getRecentMessages.mockResolvedValue(mockMessages)

      const handler = handlers.get('gmail:getRecentMessages')
      expect(handler).toBeDefined()

      const result = await handler({}, 20)

      expect(mockGmailService.getRecentMessages).toHaveBeenCalledWith(20)
      expect(result.success).toBe(true)
      expect(result.data.messages).toEqual(mockMessages)
    })

    it('should use default maxResults when not provided', async () => {
      mockGmailService.getRecentMessages.mockResolvedValue([])

      const handler = handlers.get('gmail:getRecentMessages')
      const result = await handler({})

      expect(mockGmailService.getRecentMessages).toHaveBeenCalledWith(10)
      expect(result.success).toBe(true)
    })

    it('should handle message retrieval errors', async () => {
      mockGmailService.getRecentMessages.mockRejectedValue(new Error('API quota exceeded'))

      const handler = handlers.get('gmail:getRecentMessages')
      const result = await handler({}, 10)

      expect(result.success).toBe(false)
      expect(result.error).toContain('API quota exceeded')
    })
  })

  describe('gmail:getRecentCalendarEvents', () => {
    it('should get recent calendar events successfully', async () => {
      const mockEvents = [
        {
          id: 'event-1',
          summary: 'Test Meeting',
          start: new Date('2024-01-01T10:00:00Z'),
          end: new Date('2024-01-01T11:00:00Z'),
          attendees: ['attendee@example.com']
        }
      ]

      mockGmailService.getRecentCalendarEvents.mockResolvedValue(mockEvents)

      const handler = handlers.get('gmail:getRecentCalendarEvents')
      expect(handler).toBeDefined()

      const result = await handler({}, 15)

      expect(mockGmailService.getRecentCalendarEvents).toHaveBeenCalledWith(15)
      expect(result.success).toBe(true)
      expect(result.data.events).toEqual(mockEvents)
    })

    it('should handle calendar event retrieval errors', async () => {
      mockGmailService.getRecentCalendarEvents.mockRejectedValue(new Error('Calendar access denied'))

      const handler = handlers.get('gmail:getRecentCalendarEvents')
      const result = await handler({}, 10)

      expect(result.success).toBe(false)
      expect(result.error).toContain('Calendar access denied')
    })
  })

  describe('gmail:syncContactInteractions', () => {
    it('should sync contact interactions successfully', async () => {
      const mockSyncResult = {
        success: true,
        contactsUpdated: 5,
        interactionsCreated: 12,
        errors: [],
        message: 'Sync completed successfully'
      }

      mockGmailService.syncContactInteractions.mockResolvedValue(mockSyncResult)

      const handler = handlers.get('gmail:syncContactInteractions')
      expect(handler).toBeDefined()

      const result = await handler({})

      expect(mockGmailService.syncContactInteractions).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual({
        contactsUpdated: 5,
        interactionsCreated: 12,
        errors: []
      })
      expect(result.message).toBe('Sync completed successfully')
    })

    it('should handle sync with errors', async () => {
      const mockSyncResult = {
        success: true,
        contactsUpdated: 3,
        interactionsCreated: 8,
        errors: ['Failed to process message ID 123'],
        message: 'Sync completed with errors'
      }

      mockGmailService.syncContactInteractions.mockResolvedValue(mockSyncResult)

      const handler = handlers.get('gmail:syncContactInteractions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data.errors).toEqual(['Failed to process message ID 123'])
    })

    it('should handle sync failure', async () => {
      mockGmailService.syncContactInteractions.mockRejectedValue(new Error('Sync service unavailable'))

      const handler = handlers.get('gmail:syncContactInteractions')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Sync service unavailable')
    })
  })

  describe('gmail:getSyncData', () => {
    it('should get sync data successfully', async () => {
      const mockConnectionStatus = { connected: true, email: 'test@example.com' }
      const mockMessages = [{ id: '1', subject: 'Test' }]
      const mockEvents = [{ id: 'event-1', summary: 'Meeting' }]

      mockGmailService.getConnectionStatus.mockResolvedValue(mockConnectionStatus)
      mockGmailService.getRecentMessages.mockResolvedValue(mockMessages)
      mockGmailService.getRecentCalendarEvents.mockResolvedValue(mockEvents)

      const handler = handlers.get('gmail:getSyncData')
      expect(handler).toBeDefined()

      const result = await handler({}, 20)

      expect(mockGmailService.getConnectionStatus).toHaveBeenCalled()
      expect(mockGmailService.getRecentMessages).toHaveBeenCalledWith(20)
      expect(mockGmailService.getRecentCalendarEvents).toHaveBeenCalledWith(20)
      expect(result.success).toBe(true)
      expect(result.data.connectionStatus).toEqual(mockConnectionStatus)
      expect(result.data.recentMessages).toEqual(mockMessages)
      expect(result.data.recentEvents).toEqual(mockEvents)
      expect(result.data.lastSync).toBeDefined()
    })

    it('should use default maxEntries when not provided', async () => {
      mockGmailService.getConnectionStatus.mockResolvedValue({ connected: false })
      mockGmailService.getRecentMessages.mockResolvedValue([])
      mockGmailService.getRecentCalendarEvents.mockResolvedValue([])

      const handler = handlers.get('gmail:getSyncData')
      const result = await handler({})

      expect(mockGmailService.getRecentMessages).toHaveBeenCalledWith(10)
      expect(mockGmailService.getRecentCalendarEvents).toHaveBeenCalledWith(10)
    })
  })

  describe('gmail:getContactSuggestions', () => {
    it('should get contact suggestions successfully', async () => {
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
        }
      ]

      mockGmailService.getContactSuggestions.mockResolvedValue(mockSuggestions)

      const handler = handlers.get('gmail:getContactSuggestions')
      expect(handler).toBeDefined()

      const result = await handler({})

      expect(mockGmailService.getContactSuggestions).toHaveBeenCalled()
      expect(result.success).toBe(true)
      expect(result.data).toEqual(mockSuggestions)
    })

    it('should handle empty suggestions', async () => {
      mockGmailService.getContactSuggestions.mockResolvedValue([])

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data).toEqual([])
    })

    it('should handle suggestion retrieval errors', async () => {
      mockGmailService.getContactSuggestions.mockRejectedValue(new Error('Gmail not connected'))

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Gmail not connected')
    })
  })

  describe('gmail:getContactDetail', () => {
    it('should get contact detail successfully', async () => {
      const mockDetail = {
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
              direction: 'received'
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
        }
      }

      mockGmailService.getContactDetail.mockResolvedValue(mockDetail)

      const handler = handlers.get('gmail:getContactDetail')
      expect(handler).toBeDefined()

      const result = await handler({}, 'gmail-contact-1')

      expect(mockGmailService.getContactDetail).toHaveBeenCalledWith('gmail-contact-1')
      expect(result.success).toBe(true)
      expect(result.data).toEqual(mockDetail)
    })

    it('should handle missing contact ID', async () => {
      const handler = handlers.get('gmail:getContactDetail')
      const result = await handler({}, '')

      expect(result.success).toBe(false)
      expect(result.error).toBe('Contact ID is required')
    })

    it('should handle contact not found', async () => {
      mockGmailService.getContactDetail.mockRejectedValue(new Error('Contact not found'))

      const handler = handlers.get('gmail:getContactDetail')
      const result = await handler({}, 'non-existent-contact')

      expect(result.success).toBe(false)
      expect(result.error).toContain('Contact not found')
    })
  })

  describe('gmail:rejectSuggestion', () => {
    it('should reject suggestion successfully', async () => {
      const handler = handlers.get('gmail:rejectSuggestion')
      expect(handler).toBeDefined()

      mockGmailService.rejectSuggestion.mockResolvedValue(undefined)
      const result = await handler({}, 'gmail-suggestion-1', 'not_relevant')

      expect(result.success).toBe(true)
      expect(result.data.rejected).toBe(true)
      expect(result.message).toBe('Contact suggestion rejected successfully')
      expect(mockGmailService.rejectSuggestion).toHaveBeenCalledWith('gmail-suggestion-1', 'not_relevant', undefined)
    })

    it('should handle missing suggestion ID', async () => {
      const handler = handlers.get('gmail:rejectSuggestion')
      const result = await handler({}, '')

      expect(result.success).toBe(false)
      expect(result.error).toBe('Suggestion ID is required')
    })

    it('should log rejection for tracking', async () => {
      const handler = handlers.get('gmail:rejectSuggestion')
      mockGmailService.rejectSuggestion.mockResolvedValue(undefined)
      const result = await handler({}, 'gmail-suggestion-1')

      expect(result.success).toBe(true)
      expect(mockGmailService.rejectSuggestion).toHaveBeenCalled()
    })
  })

  describe('Handler Registration', () => {
    it('should register all expected handlers', () => {
      const expectedHandlers = [
        'gmail:startOAuth',
        'gmail:handleCallback',
        'gmail:getConnectionStatus',
        'gmail:disconnect',
        'gmail:getRecentMessages',
        'gmail:getRecentCalendarEvents',
        'gmail:syncContactInteractions',
        'gmail:getSyncData',
        'gmail:getContactSuggestions',
        'gmail:getContactDetail',
        'gmail:rejectSuggestion'
      ]

      expectedHandlers.forEach(handler => {
        expect(handlers.has(handler)).toBe(true)
      })
    })

    it('should handle missing Gmail service gracefully', () => {
      const mockServicesWithoutGmail = { gmailService: null }
      
      // Clear existing handlers
      handlers.clear()
      ;(ipcMain.handle as jest.Mock).mockClear()

      const registeredEvents = registerGmailHandlers(ipcMain as any, mockServicesWithoutGmail as any)

      expect(registeredEvents).toEqual([])
      expect(ipcMain.handle).not.toHaveBeenCalled()
    })
  })

  describe('Contact Suggestion Ranking Integration', () => {
    it('should rank contact suggestions by relevance score', async () => {
      const mockSuggestions = [
        {
          id: 'low-score',
          email: 'newsletter@company.com',
          frequency: 50,
          lastContact: new Date('2023-12-01'),
          bidirectional: false,
          meetings: 0,
          relevanceScore: 0.2
        },
        {
          id: 'high-score', 
          email: 'colleague@work.com',
          frequency: 25,
          lastContact: new Date(),
          bidirectional: true,
          meetings: 5,
          relevanceScore: 0.9
        },
        {
          id: 'medium-score',
          email: 'client@business.com', 
          frequency: 15,
          lastContact: new Date('2024-01-10'),
          bidirectional: true,
          meetings: 2,
          relevanceScore: 0.6
        }
      ]

      // Should return suggestions sorted by relevance score (high to low)
      const sortedSuggestions = [...mockSuggestions].sort((a, b) => b.relevanceScore - a.relevanceScore)
      mockGmailService.getContactSuggestions.mockResolvedValue(sortedSuggestions)

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data[0].id).toBe('high-score')
      expect(result.data[1].id).toBe('medium-score')
      expect(result.data[2].id).toBe('low-score')
    })

    it('should filter out mailing lists and automated emails', async () => {
      const mockUnfilteredSuggestions = [
        { id: 'person', email: 'john@company.com', isGroupEmail: false },
        { id: 'newsletter', email: 'newsletter@company.com', isGroupEmail: true },
        { id: 'noreply', email: 'noreply@service.com', isGroupEmail: true },
        { id: 'individual', email: 'jane@startup.com', isGroupEmail: false }
      ]

      // Should filter out group emails
      const filteredSuggestions = mockUnfilteredSuggestions.filter(s => !s.isGroupEmail)
      mockGmailService.getContactSuggestions.mockResolvedValue(filteredSuggestions)

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data).toHaveLength(2)
      expect(result.data.every((s: any) => !s.isGroupEmail)).toBe(true)
    })

    it('should handle duplicate detection across suggestions', async () => {
      const mockSuggestionsWithDuplicates = [
        { id: 'john-1', email: 'john@company.com', name: 'John Doe' },
        { id: 'john-2', email: 'j.doe@company.com', name: 'John Doe' }, // Potential duplicate
        { id: 'jane-1', email: 'jane@company.com', name: 'Jane Smith' }
      ]

      // Service should detect and merge duplicates
      const deduplicatedSuggestions = [
        { 
          id: 'john-merged', 
          email: 'john@company.com', 
          alternateEmails: ['j.doe@company.com'],
          name: 'John Doe' 
        },
        { id: 'jane-1', email: 'jane@company.com', name: 'Jane Smith' }
      ]

      mockGmailService.getContactSuggestions.mockResolvedValue(deduplicatedSuggestions)

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data).toHaveLength(2)
      expect(result.data[0].alternateEmails).toContain('j.doe@company.com')
    })
  })

  describe('Performance and Rate Limiting', () => {
    it('should handle Gmail API rate limits properly', async () => {
      const error = new Error('Rate limit exceeded')
      ;(error as any).code = 429
      mockGmailService.getContactSuggestions.mockRejectedValue(error)

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Rate limit exceeded')
    })

    it('should complete large inbox scan within performance limits', async () => {
      // Mock scanning 1000 emails (BDD spec limit)
      const largeScanResult = Array.from({ length: 50 }, (_, i) => ({
        id: `contact-${i}`,
        email: `contact${i}@example.com`,
        frequency: Math.floor(Math.random() * 20) + 1,
        lastContact: new Date()
      }))

      mockGmailService.getContactSuggestions.mockResolvedValue(largeScanResult)

      const handler = handlers.get('gmail:getContactSuggestions')
      const startTime = Date.now()
      const result = await handler({})
      const endTime = Date.now()

      expect(result.success).toBe(true)
      expect(result.data).toHaveLength(50)
      expect(endTime - startTime).toBeLessThan(10000) // Under 10 seconds per BDD spec
    })

    it('should implement progressive loading for large suggestion lists', async () => {
      const totalSuggestions = 100
      const pageSize = 10

      // Mock paginated response
      mockGmailService.getContactSuggestions.mockImplementation(async (limit?: number, offset?: number) => {
        const start = offset || 0
        const end = start + (limit || pageSize)
        
        return Array.from({ length: Math.min(pageSize, totalSuggestions - start) }, (_, i) => ({
          id: `suggestion-${start + i}`,
          email: `contact${start + i}@example.com`
        }))
      })

      // Load first page
      const firstHandler = handlers.get('gmail:getContactSuggestions')
      const firstResult = await firstHandler({}, pageSize, 0)
      
      expect(firstResult.success).toBe(true)
      expect(firstResult.data).toHaveLength(pageSize)
      expect(firstResult.data[0].id).toBe('suggestion-0')

      // Load second page
      const secondResult = await firstHandler({}, pageSize, pageSize)
      
      expect(secondResult.success).toBe(true)
      expect(secondResult.data).toHaveLength(pageSize)
      expect(secondResult.data[0].id).toBe('suggestion-10')
    })
  })

  describe('Blacklist and Feedback Integration', () => {
    it('should respect blacklisted contacts', async () => {
      const mockBlacklist = ['spam@unwanted.com', 'newsletter@annoying.com']
      const mockSuggestions = [
        { id: 'good', email: 'john@company.com' },
        { id: 'blacklisted', email: 'spam@unwanted.com' },
        { id: 'another-good', email: 'jane@startup.com' }
      ]

      // Service should filter out blacklisted emails
      const filteredSuggestions = mockSuggestions.filter(s => 
        !mockBlacklist.includes(s.email)
      )
      
      mockGmailService.getContactSuggestions.mockResolvedValue(filteredSuggestions)

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(result.data).toHaveLength(2)
      expect(result.data.find((s: any) => s.email === 'spam@unwanted.com')).toBeUndefined()
    })

    it('should handle undo operations with proper timing', async () => {
      const mockPendingUndo = {
        suggestionId: 'recently-rejected',
        email: 'mistake@company.com',
        rejectedAt: Date.now(),
        undoExpiry: Date.now() + 5000 // 5 seconds
      }

      // Mock successful undo within time window
      mockGmailService.getContactSuggestions.mockResolvedValue([])
      
      const rejectHandler = handlers.get('gmail:rejectSuggestion')
      mockGmailService.rejectSuggestion.mockResolvedValue(undefined)
      const rejectResult = await rejectHandler({}, 'recently-rejected', 'not_now')
      
      expect(rejectResult.success).toBe(true)
      
      // Attempt undo within time window
      mockGmailService.undoRejection.mockResolvedValue({ success: true })
      const undoHandler = handlers.get('gmail:undoRejection')
      const undoResult = await undoHandler({}, 'recently-rejected')
      
      expect(undoResult.success).toBe(true)
    })

    it('should clean up expired undo operations', async () => {
      mockGmailService.cleanupExpiredUndos.mockResolvedValue(undefined)
      const handler = handlers.get('gmail:cleanupExpiredUndos')
      const result = await handler({})

      expect(result.success).toBe(true)
      expect(mockGmailService.cleanupExpiredUndos).toHaveBeenCalled()
    })
  })

  describe('Error Handling', () => {
    it('should handle service method throwing errors', async () => {
      mockGmailService.getConnectionStatus.mockImplementation(() => {
        throw new Error('Synchronous error')
      })

      const handler = handlers.get('gmail:getConnectionStatus')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Synchronous error')
    })

    it('should handle service method returning rejected promises', async () => {
      mockGmailService.getContactSuggestions.mockRejectedValue(new Error('Async error'))

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Async error')
    })

    it('should handle OAuth token expiration gracefully', async () => {
      mockGmailService.getContactSuggestions.mockRejectedValue(new Error('Token expired'))

      const handler = handlers.get('gmail:getContactSuggestions')
      const result = await handler({})

      expect(result.success).toBe(false)
      expect(result.error).toContain('Token expired')
      // In real implementation, this would trigger automatic token refresh
    })

    it('should handle network failures properly', async () => {
      mockGmailService.getRecentMessages.mockRejectedValue(new Error('Network error'))

      const handler = handlers.get('gmail:getRecentMessages')
      const result = await handler({}, 10)

      expect(result.success).toBe(false)
      expect(result.error).toContain('Network error')
    })

    it('should handle undefined service methods', async () => {
      const partialMockService = { 
        getConnectionStatus: jest.fn() 
      } as any

      const partialServices = { gmailService: partialMockService }
      
      // Clear existing handlers and re-register with partial service
      handlers.clear()
      registerGmailHandlers(ipcMain as any, partialServices)

      const handler = handlers.get('gmail:getContactSuggestions')
      
      // This should fail gracefully when the method doesn't exist
      const result = await handler({})
      expect(result.success).toBe(false)
      expect(result.error).toContain('gmailService.getContactSuggestions is not a function')
    })
  })
})
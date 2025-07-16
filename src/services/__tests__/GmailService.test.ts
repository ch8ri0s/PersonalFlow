import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import { GmailService } from '../GmailService'
import { SecureStorage } from '../secureStorage'
import { ContactEmailMatcher } from '../ContactEmailMatcher'
import { google } from 'googleapis'
import { OAuth2Client } from 'google-auth-library'
import { logger } from '../../utils/logger'

// Mock dependencies
jest.mock('../secureStorage')
jest.mock('../ContactEmailMatcher')
jest.mock('googleapis')
jest.mock('google-auth-library')
jest.mock('../../utils/logger')

// Mock environment variables
process.env.GOOGLE_CLIENT_ID = 'test-client-id'
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret'
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:8080/auth/google/callback'

describe('GmailService', () => {
  let gmailService: GmailService
  let mockSecureStorage: jest.Mocked<SecureStorage>
  let mockOAuth2Client: jest.Mocked<OAuth2Client>
  let mockGmail: any
  let mockCalendar: any
  let mockContactEmailMatcher: jest.Mocked<ContactEmailMatcher>

  beforeEach(() => {
    // Mock SecureStorage
    mockSecureStorage = {
      getCredentials: jest.fn(),
      setCredentials: jest.fn(),
      deleteCredentials: jest.fn(),
      setBiometricService: jest.fn(),
      setUserId: jest.fn()
    } as any

    // Mock OAuth2Client
    mockOAuth2Client = {
      generateAuthUrl: jest.fn(),
      getToken: jest.fn(),
      setCredentials: jest.fn(),
      refreshAccessToken: jest.fn(),
      revokeToken: jest.fn(),
      credentials: {}
    } as any

    // Mock Gmail API
    mockGmail = {
      users: {
        getProfile: jest.fn(),
        messages: {
          list: jest.fn(),
          get: jest.fn()
        }
      }
    }

    // Mock Calendar API
    mockCalendar = {
      events: {
        list: jest.fn()
      }
    }

    // Mock ContactEmailMatcher
    mockContactEmailMatcher = {
      initialize: jest.fn(),
      findContactsByEmail: jest.fn(),
      recordInteraction: jest.fn()
    } as any

    // Mock google APIs
    ;(google.auth.OAuth2 as jest.Mock).mockReturnValue(mockOAuth2Client)
    ;(google.gmail as jest.Mock).mockReturnValue(mockGmail)
    ;(google.calendar as jest.Mock).mockReturnValue(mockCalendar)
    ;(SecureStorage as jest.Mock).mockReturnValue(mockSecureStorage)
    ;(ContactEmailMatcher as jest.Mock).mockReturnValue(mockContactEmailMatcher)

    gmailService = new GmailService()
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('OAuth Configuration', () => {
    it('should initialize OAuth client with environment variables', async () => {
      expect(google.auth.OAuth2).toHaveBeenCalledWith(
        'test-client-id',
        'test-client-secret',
        'http://localhost:8080/auth/google/callback'
      )
    })

    it('should throw error when OAuth credentials are missing', async () => {
      delete process.env.GOOGLE_CLIENT_ID
      delete process.env.GOOGLE_CLIENT_SECRET

      const service = new GmailService()
      await expect(service.startOAuthFlow()).rejects.toThrow(/Gmail integration is not configured/)
    })
  })

  describe('OAuth Flow', () => {
    it('should generate OAuth URL with correct parameters', async () => {
      const mockAuthUrl = 'https://accounts.google.com/oauth2/auth?client_id=test...'
      mockOAuth2Client.generateAuthUrl.mockReturnValue(mockAuthUrl)

      const result = await gmailService.startOAuthFlow()

      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith({
        access_type: 'offline',
        scope: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/calendar.readonly'],
        redirect_uri: 'http://localhost:8080/auth/google/callback',
        prompt: 'consent'
      })
      expect(result).toBe('OAuth authorization successful')
    })

    it('should handle OAuth callback with valid code', async () => {
      const mockTokens = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      mockOAuth2Client.getToken.mockResolvedValue({ tokens: mockTokens })
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'test@example.com' }
      })

      // Access private method for testing
      const handleOAuthCallback = (gmailService as any).handleOAuthCallback
      await handleOAuthCallback.call(gmailService, 'test-auth-code')

      expect(mockOAuth2Client.getToken).toHaveBeenCalledWith('test-auth-code')
      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith(mockTokens)
      expect(mockSecureStorage.setCredentials).toHaveBeenCalled()
    })

    it('should handle OAuth callback with invalid code', async () => {
      mockOAuth2Client.getToken.mockRejectedValue(new Error('invalid_grant'))

      const handleOAuthCallback = (gmailService as any).handleOAuthCallback
      await expect(handleOAuthCallback.call(gmailService, 'invalid-code')).rejects.toThrow('invalid_grant')
    })
  })

  describe('Connection Status', () => {
    it('should return connected status with email when authenticated', async () => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      mockSecureStorage.getCredentials.mockResolvedValue(JSON.stringify({
        ...mockCredentials,
        saved_at: Date.now(),
        version: '1.0'
      }))
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'test@example.com' }
      })

      const status = await gmailService.getConnectionStatus()

      expect(status).toEqual({
        connected: true,
        email: 'test@example.com'
      })
    })

    it('should return disconnected status when not authenticated', async () => {
      mockSecureStorage.getCredentials.mockResolvedValue(null)

      const status = await gmailService.getConnectionStatus()

      expect(status).toEqual({
        connected: false
      })
    })

    it('should refresh expired tokens automatically', async () => {
      const expiredCredentials = {
        access_token: 'expired-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() - 3600000 // Expired 1 hour ago
      }

      const refreshedCredentials = {
        access_token: 'new-access-token',
        refresh_token: 'test-refresh-token',
        expiry_date: Date.now() + 3600000
      }

      mockSecureStorage.getCredentials.mockResolvedValue(JSON.stringify({
        ...expiredCredentials,
        saved_at: Date.now(),
        version: '1.0'
      }))
      mockOAuth2Client.refreshAccessToken.mockResolvedValue({
        credentials: refreshedCredentials
      })
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'test@example.com' }
      })

      const status = await gmailService.getConnectionStatus()

      expect(mockOAuth2Client.refreshAccessToken).toHaveBeenCalled()
      expect(mockSecureStorage.setCredentials).toHaveBeenCalled()
      expect(status.connected).toBe(true)
    })
  })

  describe('Disconnect', () => {
    it('should revoke tokens and clear credentials', async () => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      // Set up service with credentials
      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client

      mockOAuth2Client.revokeToken.mockResolvedValue({})
      mockSecureStorage.deleteCredentials.mockResolvedValue({})

      await gmailService.disconnect()

      expect(mockOAuth2Client.revokeToken).toHaveBeenCalledWith('test-access-token')
      expect(mockSecureStorage.deleteCredentials).toHaveBeenCalledWith('oauth-tokens')
      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith({})
      expect((gmailService as any).credentials).toBeNull()
    })

    it('should handle revocation failure gracefully', async () => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client

      mockOAuth2Client.revokeToken.mockRejectedValue(new Error('Token already revoked'))
      mockSecureStorage.deleteCredentials.mockResolvedValue({})

      await gmailService.disconnect()

      expect(mockSecureStorage.deleteCredentials).toHaveBeenCalledWith('oauth-tokens')
      expect((gmailService as any).credentials).toBeNull()
    })
  })

  describe('Recent Messages', () => {
    beforeEach(() => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client
      ;(gmailService as any).gmail = mockGmail
    })

    it('should fetch recent messages successfully', async () => {
      const mockMessages = [
        { id: '1', threadId: 'thread-1' },
        { id: '2', threadId: 'thread-2' }
      ]

      const mockMessageDetails = {
        '1': {
          data: {
            id: '1',
            threadId: 'thread-1',
            snippet: 'Test message 1',
            payload: {
              headers: [
                { name: 'From', value: 'sender@example.com' },
                { name: 'To', value: 'recipient@example.com' },
                { name: 'Subject', value: 'Test Subject 1' },
                { name: 'Date', value: 'Mon, 01 Jan 2024 12:00:00 GMT' }
              ]
            }
          }
        },
        '2': {
          data: {
            id: '2',
            threadId: 'thread-2',
            snippet: 'Test message 2',
            payload: {
              headers: [
                { name: 'From', value: 'sender2@example.com' },
                { name: 'To', value: 'recipient2@example.com' },
                { name: 'Subject', value: 'Test Subject 2' },
                { name: 'Date', value: 'Mon, 01 Jan 2024 12:30:00 GMT' }
              ]
            }
          }
        }
      }

      mockGmail.users.messages.list.mockResolvedValue({
        data: { messages: mockMessages }
      })

      mockGmail.users.messages.get.mockImplementation(({ id }) => {
        return Promise.resolve(mockMessageDetails[id])
      })

      const result = await gmailService.getRecentMessages(10)

      expect(mockGmail.users.messages.list).toHaveBeenCalledWith({
        userId: 'me',
        maxResults: 10,
        q: 'in:inbox OR in:sent'
      })

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({
        id: '1',
        threadId: 'thread-1',
        from: 'sender@example.com',
        to: 'recipient@example.com',
        subject: 'Test Subject 1',
        date: new Date('Mon, 01 Jan 2024 12:00:00 GMT'),
        snippet: 'Test message 1'
      })
    })

    it('should handle empty message list', async () => {
      mockGmail.users.messages.list.mockResolvedValue({
        data: { messages: [] }
      })

      const result = await gmailService.getRecentMessages(10)

      expect(result).toEqual([])
    })

    it('should handle API errors gracefully', async () => {
      mockGmail.users.messages.list.mockRejectedValue(new Error('API Error'))

      await expect(gmailService.getRecentMessages(10)).rejects.toThrow('API Error')
    })
  })

  describe('Recent Calendar Events', () => {
    beforeEach(() => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client
      ;(gmailService as any).calendar = mockCalendar
    })

    it('should fetch recent calendar events successfully', async () => {
      const mockEvents = [
        {
          id: 'event-1',
          summary: 'Test Meeting 1',
          start: { dateTime: '2024-01-01T10:00:00Z' },
          end: { dateTime: '2024-01-01T11:00:00Z' },
          attendees: [
            { email: 'attendee1@example.com' },
            { email: 'attendee2@example.com' }
          ]
        },
        {
          id: 'event-2',
          summary: 'Test Meeting 2',
          start: { dateTime: '2024-01-01T14:00:00Z' },
          end: { dateTime: '2024-01-01T15:00:00Z' },
          attendees: [
            { email: 'attendee3@example.com' }
          ]
        }
      ]

      mockCalendar.events.list.mockResolvedValue({
        data: { items: mockEvents }
      })

      const result = await gmailService.getRecentCalendarEvents(10)

      expect(mockCalendar.events.list).toHaveBeenCalledWith({
        calendarId: 'primary',
        timeMin: expect.any(String),
        maxResults: 10,
        singleEvents: true,
        orderBy: 'startTime'
      })

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({
        id: 'event-1',
        summary: 'Test Meeting 1',
        start: new Date('2024-01-01T10:00:00Z'),
        end: new Date('2024-01-01T11:00:00Z'),
        attendees: ['attendee1@example.com', 'attendee2@example.com']
      })
    })

    it('should handle events without attendees', async () => {
      const mockEvents = [
        {
          id: 'event-1',
          summary: 'Solo Meeting',
          start: { dateTime: '2024-01-01T10:00:00Z' },
          end: { dateTime: '2024-01-01T11:00:00Z' }
        }
      ]

      mockCalendar.events.list.mockResolvedValue({
        data: { items: mockEvents }
      })

      const result = await gmailService.getRecentCalendarEvents(10)

      expect(result[0].attendees).toEqual([])
    })
  })

  describe('Contact Suggestions', () => {
    beforeEach(() => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client
      ;(gmailService as any).gmail = mockGmail
      ;(gmailService as any).calendar = mockCalendar
    })

    it('should return contact suggestions based on email frequency', async () => {
      // Mock connection status
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'user@example.com' }
      })

      // Mock existing contacts (empty for simplicity)
      const mockExistingContacts = []

      // Mock recent messages
      const mockMessages = [
        {
          id: '1',
          threadId: 'thread-1',
          from: 'John Doe <john@example.com>',
          to: 'user@example.com',
          subject: 'Project Update',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'Project is going well'
        },
        {
          id: '2',
          threadId: 'thread-2',
          from: 'John Doe <john@example.com>',
          to: 'user@example.com',
          subject: 'Follow up',
          date: new Date('2024-01-02T10:00:00Z'),
          snippet: 'Following up on our discussion'
        }
      ]

      // Mock calendar events
      const mockEvents = [
        {
          id: 'event-1',
          summary: 'Meeting with John',
          start: new Date('2024-01-03T10:00:00Z'),
          end: new Date('2024-01-03T11:00:00Z'),
          attendees: ['john@example.com']
        }
      ]

      // Mock DatabaseService and ContactService
      const mockDatabaseService = {
        getInstance: jest.fn().mockResolvedValue({})
      }
      const mockContactService = {
        initialize: jest.fn(),
        getAll: jest.fn().mockResolvedValue(mockExistingContacts)
      }

      // Setup spies
      jest.spyOn(gmailService, 'getConnectionStatus').mockResolvedValue({
        connected: true,
        email: 'user@example.com'
      })
      jest.spyOn(gmailService, 'getRecentMessages').mockResolvedValue(mockMessages)
      jest.spyOn(gmailService, 'getRecentCalendarEvents').mockResolvedValue(mockEvents)

      // Mock database and contact service imports
      jest.doMock('../../services/DatabaseService', () => ({
        getInstance: mockDatabaseService.getInstance
      }))
      jest.doMock('../../services/ContactService', () => mockContactService)

      const suggestions = await gmailService.getContactSuggestions()

      expect(suggestions).toHaveLength(1)
      expect(suggestions[0]).toEqual({
        id: expect.stringMatching(/^gmail-suggestion-/),
        name: 'John Doe',
        email: 'john@example.com',
        frequency: 3, // 2 emails + 1 calendar event
        lastContact: expect.any(Date),
        source: 'gmail',
        additionalData: {
          company: 'Example',
          suggestedFirstName: 'John',
          suggestedLastName: 'Doe'
        }
      })
    })

    it('should filter out existing contacts from suggestions', async () => {
      // Mock connection status
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'user@example.com' }
      })

      // Mock existing contacts with john@example.com
      const mockExistingContacts = [
        {
          id: '1',
          email: 'john@example.com',
          first_name: 'John',
          last_name: 'Doe'
        }
      ]

      // Mock recent messages
      const mockMessages = [
        {
          id: '1',
          threadId: 'thread-1',
          from: 'John Doe <john@example.com>',
          to: 'user@example.com',
          subject: 'Project Update',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'Project is going well'
        }
      ]

      // Setup spies
      jest.spyOn(gmailService, 'getConnectionStatus').mockResolvedValue({
        connected: true,
        email: 'user@example.com'
      })
      jest.spyOn(gmailService, 'getRecentMessages').mockResolvedValue(mockMessages)
      jest.spyOn(gmailService, 'getRecentCalendarEvents').mockResolvedValue([])

      // Mock database and contact service
      jest.doMock('../../services/DatabaseService', () => ({
        getInstance: jest.fn().mockResolvedValue({})
      }))
      jest.doMock('../../services/ContactService', () => ({
        initialize: jest.fn(),
        getAll: jest.fn().mockResolvedValue(mockExistingContacts)
      }))

      const suggestions = await gmailService.getContactSuggestions()

      expect(suggestions).toHaveLength(0) // Should be filtered out
    })

    it('should exclude automated and system emails from suggestions', async () => {
      // Mock connection status
      mockGmail.users.getProfile.mockResolvedValue({
        data: { emailAddress: 'user@example.com' }
      })

      // Mock messages with automated emails
      const mockMessages = [
        {
          id: '1',
          threadId: 'thread-1',
          from: 'noreply@example.com',
          to: 'user@example.com',
          subject: 'Automated notification',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'This is an automated message'
        },
        {
          id: '2',
          threadId: 'thread-2',
          from: 'support@example.com',
          to: 'user@example.com',
          subject: 'Support ticket',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'Support response'
        }
      ]

      // Setup spies
      jest.spyOn(gmailService, 'getConnectionStatus').mockResolvedValue({
        connected: true,
        email: 'user@example.com'
      })
      jest.spyOn(gmailService, 'getRecentMessages').mockResolvedValue(mockMessages)
      jest.spyOn(gmailService, 'getRecentCalendarEvents').mockResolvedValue([])

      // Mock database and contact service
      jest.doMock('../../services/DatabaseService', () => ({
        getInstance: jest.fn().mockResolvedValue({})
      }))
      jest.doMock('../../services/ContactService', () => ({
        initialize: jest.fn(),
        getAll: jest.fn().mockResolvedValue([])
      }))

      const suggestions = await gmailService.getContactSuggestions()

      expect(suggestions).toHaveLength(0) // Should be filtered out
    })

    it('should handle timeout gracefully', async () => {
      // Mock a service that takes too long
      jest.spyOn(gmailService, 'getConnectionStatus').mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({ connected: true }), 20000))
      )

      const suggestions = await gmailService.getContactSuggestions()

      expect(suggestions).toEqual([]) // Should return empty array on timeout
    })
  })

  describe('Contact Sync', () => {
    beforeEach(() => {
      const mockCredentials = {
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      ;(gmailService as any).credentials = mockCredentials
      ;(gmailService as any).oauth2Client = mockOAuth2Client
      ;(gmailService as any).gmail = mockGmail
      ;(gmailService as any).calendar = mockCalendar
      ;(gmailService as any).emailMatcher = mockContactEmailMatcher
    })

    it('should sync contact interactions from emails and calendar', async () => {
      // Mock messages and events
      const mockMessages = [
        {
          id: '1',
          threadId: 'thread-1',
          from: 'john@example.com',
          to: 'user@example.com',
          subject: 'Test Subject',
          date: new Date('2024-01-01T10:00:00Z'),
          snippet: 'Test message'
        }
      ]

      const mockEvents = [
        {
          id: 'event-1',
          summary: 'Test Meeting',
          start: new Date('2024-01-01T14:00:00Z'),
          end: new Date('2024-01-01T15:00:00Z'),
          attendees: ['john@example.com']
        }
      ]

      const mockContacts = [
        {
          id: 'contact-1',
          email: 'john@example.com',
          first_name: 'John',
          last_name: 'Doe'
        }
      ]

      // Setup spies
      jest.spyOn(gmailService, 'getRecentMessages').mockResolvedValue(mockMessages)
      jest.spyOn(gmailService, 'getRecentCalendarEvents').mockResolvedValue(mockEvents)
      jest.spyOn(gmailService, 'getUserEmail').mockResolvedValue('user@example.com')

      mockContactEmailMatcher.findContactsByEmail.mockResolvedValue([
        { contact: mockContacts[0], emails: ['john@example.com'] }
      ])
      mockContactEmailMatcher.recordInteraction.mockResolvedValue(true)

      const result = await gmailService.syncContactInteractions()

      expect(result.success).toBe(true)
      expect(result.contactsUpdated).toBeGreaterThan(0)
      expect(result.interactionsCreated).toBeGreaterThan(0)
      expect(mockContactEmailMatcher.recordInteraction).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_id: 'contact-1',
          interaction_type: 'email_received',
          interaction_date: expect.any(Date),
          metadata: expect.objectContaining({
            subject: 'Test Subject',
            from: 'john@example.com',
            to: 'user@example.com'
          })
        })
      )
    })

    it('should handle sync errors gracefully', async () => {
      mockContactEmailMatcher.findContactsByEmail.mockRejectedValue(new Error('Database error'))

      const result = await gmailService.syncContactInteractions()

      expect(result.success).toBe(false)
      expect(result.errors).toContain('Email sync failed: Database error')
    })

    it('should handle missing email matcher', async () => {
      ;(gmailService as any).emailMatcher = null

      const result = await gmailService.syncContactInteractions()

      expect(result.success).toBe(false)
      expect(result.errors).toContain('Email matcher not initialized')
    })
  })

  describe('Credential Management', () => {
    it('should validate credential format correctly', async () => {
      const validCredentials = {
        access_token: 'valid-token',
        refresh_token: 'valid-refresh',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      const isValid = (gmailService as any).isValidStoredCredentials(validCredentials)
      expect(isValid).toBe(true)
    })

    it('should reject invalid credential format', async () => {
      const invalidCredentials = {
        access_token: 'valid-token',
        // Missing refresh_token
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000
      }

      const isValid = (gmailService as any).isValidStoredCredentials(invalidCredentials)
      expect(isValid).toBe(false)
    })

    it('should clear invalid credentials from storage', async () => {
      ;(gmailService as any).credentials = { access_token: 'invalid' }
      ;(gmailService as any).oauth2Client = mockOAuth2Client

      mockSecureStorage.deleteCredentials.mockResolvedValue({})

      await (gmailService as any).clearInvalidCredentials()

      expect(mockSecureStorage.deleteCredentials).toHaveBeenCalledWith('oauth-tokens')
      expect((gmailService as any).credentials).toBeNull()
      expect(mockOAuth2Client.setCredentials).toHaveBeenCalledWith({})
    })
  })

  describe('Biometric Authentication', () => {
    it('should configure biometric service correctly', () => {
      const mockBiometricService = {
        authenticateUser: jest.fn()
      }

      gmailService.setBiometricService(mockBiometricService, 'test-user')

      expect(mockSecureStorage.setBiometricService).toHaveBeenCalledWith(mockBiometricService)
      expect(mockSecureStorage.setUserId).toHaveBeenCalledWith('test-user')
    })

    it('should handle biometric service configuration errors', () => {
      const mockBiometricService = {
        authenticateUser: jest.fn()
      }

      mockSecureStorage.setBiometricService.mockImplementation(() => {
        throw new Error('Biometric service error')
      })

      expect(() => {
        gmailService.setBiometricService(mockBiometricService, 'test-user')
      }).not.toThrow()
    })
  })

  describe('Service Shutdown', () => {
    it('should shut down cleanly', async () => {
      const mockServer = {
        close: jest.fn()
      }

      ;(gmailService as any).oauthServer = mockServer

      await gmailService.shutdown()

      expect(mockServer.close).toHaveBeenCalled()
      expect((gmailService as any).oauthServer).toBeNull()
    })

    it('should handle shutdown errors gracefully', async () => {
      const mockServer = {
        close: jest.fn(() => {
          throw new Error('Server error')
        })
      }

      ;(gmailService as any).oauthServer = mockServer

      await expect(gmailService.shutdown()).resolves.not.toThrow()
    })
  })
})
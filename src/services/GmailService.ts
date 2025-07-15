import { google } from 'googleapis'
import { OAuth2Client } from 'google-auth-library'
import { SecureStorage } from './secureStorage'
import { ContactEmailMatcher } from './ContactEmailMatcher'
import { logger } from '../utils/logger'
import { BaseService } from './BaseService'
import { ServiceResult } from '../types/services'

export interface GmailMessage {
  id: string
  threadId: string
  from: string
  to: string
  subject: string
  date: Date
  snippet: string
}

export interface CalendarEvent {
  id: string
  summary: string
  start: Date
  end: Date
  attendees: string[]
}

export interface ContactSuggestion {
  id: string
  name: string
  email: string
  frequency: number
  lastContact: Date
  source: 'gmail' | 'calendar'
  additionalData: {
    company?: string
    suggestedFirstName?: string
    suggestedLastName?: string
  }
}

export interface ContactDetail {
  id: string
  name: string
  email: string
  frequency: number
  lastContact: Date
  source: 'gmail' | 'calendar'
  interactions: {
    emails: Array<{
      id: string
      subject: string
      date: Date
      direction: 'sent' | 'received'
      snippet?: string
    }>
    meetings: Array<{
      id: string
      title: string
      date: Date
      attendees: string[]
    }>
  }
  suggestedFields?: {
    first_name?: string
    last_name?: string
    company?: string
    job_title?: string
    notes?: string
  }
}

export interface SyncResult {
  success: boolean
  contactsUpdated: number
  interactionsCreated: number
  errors: string[]
  message: string
}

export interface ConnectionStatus {
  connected: boolean
  email?: string
}

export class GmailService extends BaseService {
  private oauth2Client: OAuth2Client | null = null
  private gmail: any = null
  private calendar: any = null
  private secureStorage: SecureStorage
  private emailMatcher: ContactEmailMatcher | null = null
  private credentials: any = null
  private oauthServer: any = null

  constructor() {
    super('GmailService')
    this.secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail'
    })
  }

  protected async initializeService(): Promise<void> {
    this.initializeOAuth()
    
    // Get database service for ContactEmailMatcher
    const DatabaseServiceModule = await import('./DatabaseService')
    const db = await DatabaseServiceModule.default.getInstance()
    
    this.emailMatcher = new ContactEmailMatcher(db)
    await this.emailMatcher.initialize()
    await this.loadStoredCredentials()
    logger.info('Gmail service initialized successfully')
  }

  private initializeOAuth(): void {
    const clientId = process.env.GOOGLE_CLIENT_ID
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback'

    if (!clientId || !clientSecret) {
      logger.warn('Gmail OAuth credentials not configured')
      return
    }

    this.oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri)
    this.gmail = google.gmail({ version: 'v1', auth: this.oauth2Client })
    this.calendar = google.calendar({ version: 'v3', auth: this.oauth2Client })
  }

  async startOAuthFlow(): Promise<string> {
    if (!this.oauth2Client) {
      throw new Error('Gmail integration is not configured. Please check your environment variables.')
    }

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/calendar.readonly'
      ],
      redirect_uri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback',
      prompt: 'consent'
    })

    logger.info('Generated Gmail OAuth URL', { authUrl })
    return 'OAuth authorization successful'
  }

  async handleOAuthCallback(code: string): Promise<void> {
    if (!this.oauth2Client) {
      throw new Error('OAuth client not initialized')
    }

    try {
      const { tokens } = await this.oauth2Client.getToken(code)
      this.oauth2Client.setCredentials(tokens)
      this.credentials = tokens

      // Get user email
      const profile = await this.gmail.users.getProfile({ userId: 'me' })
      const userEmail = profile.data.emailAddress

      // Store credentials securely
      const credentialsToStore = {
        ...tokens,
        saved_at: Date.now(),
        version: '1.0',
        user_email: userEmail
      }

      await this.secureStorage.setCredentials('oauth-tokens', JSON.stringify(credentialsToStore))
      logger.info('Gmail OAuth tokens stored successfully', { userEmail })

    } catch (error) {
      logger.error('OAuth callback failed', { error })
      throw error
    }
  }

  async getConnectionStatus(): Promise<ConnectionStatus> {
    try {
      await this.loadStoredCredentials()
      
      if (!this.credentials || !this.oauth2Client) {
        return { connected: false }
      }

      // Check if token is expired and refresh if needed
      if (this.credentials.expiry_date && this.credentials.expiry_date < Date.now()) {
        await this.refreshTokens()
      }

      const profile = await this.gmail.users.getProfile({ userId: 'me' })
      return {
        connected: true,
        email: profile.data.emailAddress
      }
    } catch (error) {
      logger.error('Failed to get connection status', { error })
      return { connected: false }
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.oauth2Client && this.credentials?.access_token) {
        await this.oauth2Client.revokeToken(this.credentials.access_token)
      }
    } catch (error) {
      logger.warn('Token revocation failed', { error })
    }

    await this.secureStorage.deleteCredentials('oauth-tokens')
    
    if (this.oauth2Client) {
      this.oauth2Client.setCredentials({})
    }
    
    this.credentials = null
    logger.info('Gmail disconnected successfully')
  }

  async getRecentMessages(maxResults: number = 10): Promise<GmailMessage[]> {
    if (!this.gmail || !this.credentials) {
      throw new Error('Gmail not authenticated')
    }

    try {
      const response = await this.gmail.users.messages.list({
        userId: 'me',
        maxResults,
        q: 'in:inbox OR in:sent'
      })

      const messages = response.data.messages || []
      const detailedMessages: GmailMessage[] = []

      for (const message of messages) {
        const details = await this.gmail.users.messages.get({
          userId: 'me',
          id: message.id
        })

        const headers = details.data.payload.headers
        const fromHeader = headers.find((h: any) => h.name === 'From')
        const toHeader = headers.find((h: any) => h.name === 'To')
        const subjectHeader = headers.find((h: any) => h.name === 'Subject')
        const dateHeader = headers.find((h: any) => h.name === 'Date')

        detailedMessages.push({
          id: details.data.id,
          threadId: details.data.threadId,
          from: fromHeader?.value || '',
          to: toHeader?.value || '',
          subject: subjectHeader?.value || '',
          date: new Date(dateHeader?.value || ''),
          snippet: details.data.snippet || ''
        })
      }

      return detailedMessages
    } catch (error) {
      logger.error('Failed to fetch recent messages', { error })
      throw error
    }
  }

  async getRecentCalendarEvents(maxResults: number = 10): Promise<CalendarEvent[]> {
    if (!this.calendar || !this.credentials) {
      throw new Error('Calendar not authenticated')
    }

    try {
      const response = await this.calendar.events.list({
        calendarId: 'primary',
        timeMin: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days ago
        maxResults,
        singleEvents: true,
        orderBy: 'startTime'
      })

      const events = response.data.items || []
      
      return events.map((event: any) => ({
        id: event.id,
        summary: event.summary || '',
        start: new Date(event.start.dateTime || event.start.date),
        end: new Date(event.end.dateTime || event.end.date),
        attendees: event.attendees?.map((a: any) => a.email) || []
      }))
    } catch (error) {
      logger.error('Failed to fetch calendar events', { error })
      throw error
    }
  }

  async getContactSuggestions(): Promise<ContactSuggestion[]> {
    try {
      const connectionStatus = await this.getConnectionStatus()
      if (!connectionStatus.connected) {
        return []
      }

      const userEmail = await this.getUserEmail()
      if (!userEmail) {
        return []
      }

      // Get existing contacts to filter out
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      const ContactServiceModule = await import('./ContactService')
      const contactService = new (ContactServiceModule.default as any)(db)
      await contactService.initialize()
      const existingContacts = await contactService.getAll()

      const existingEmails = new Set(existingContacts.map((c: any) => c.email?.toLowerCase()))

      // Get recent messages and calendar events
      const [messages, events] = await Promise.all([
        this.getRecentMessages(100),
        this.getRecentCalendarEvents(100)
      ])

      // Build contact interaction map
      const contactMap = new Map<string, {
        name: string
        email: string
        frequency: number
        lastContact: Date
        source: 'gmail' | 'calendar'
        company?: string
      }>()

      // Process messages
      for (const message of messages) {
        const emailAddresses = [message.from, message.to]
        
        for (const addr of emailAddresses) {
          if (!addr) continue
          
          const email = this.extractEmailFromAddress(addr)
          if (!email || email.toLowerCase() === userEmail.toLowerCase()) continue
          if (existingEmails.has(email.toLowerCase())) continue
          if (this.isAutomatedEmail(email)) continue

          const name = this.extractNameFromAddress(addr) || email
          const company = this.extractCompanyFromEmail(email)

          if (contactMap.has(email)) {
            const existing = contactMap.get(email)!
            existing.frequency++
            if (message.date > existing.lastContact) {
              existing.lastContact = message.date
            }
          } else {
            contactMap.set(email, {
              name,
              email,
              frequency: 1,
              lastContact: message.date,
              source: 'gmail',
              company
            })
          }
        }
      }

      // Process calendar events
      for (const event of events) {
        for (const attendeeEmail of event.attendees) {
          if (!attendeeEmail || attendeeEmail.toLowerCase() === userEmail.toLowerCase()) continue
          if (existingEmails.has(attendeeEmail.toLowerCase())) continue
          if (this.isAutomatedEmail(attendeeEmail)) continue

          const name = attendeeEmail.split('@')[0]
          const company = this.extractCompanyFromEmail(attendeeEmail)

          if (contactMap.has(attendeeEmail)) {
            const existing = contactMap.get(attendeeEmail)!
            existing.frequency++
            if (event.start > existing.lastContact) {
              existing.lastContact = event.start
            }
            existing.source = 'calendar'
          } else {
            contactMap.set(attendeeEmail, {
              name,
              email: attendeeEmail,
              frequency: 1,
              lastContact: event.start,
              source: 'calendar',
              company
            })
          }
        }
      }

      // Convert to suggestions and sort by frequency
      const suggestions = Array.from(contactMap.values())
        .filter(contact => contact.frequency >= 2) // Only suggest contacts with multiple interactions
        .sort((a, b) => b.frequency - a.frequency)
        .slice(0, 10)
        .map(contact => ({
          id: `gmail-suggestion-${Date.now()}-${Math.random()}`,
          name: contact.name,
          email: contact.email,
          frequency: contact.frequency,
          lastContact: contact.lastContact,
          source: contact.source,
          additionalData: {
            company: contact.company,
            suggestedFirstName: contact.name.split(' ')[0],
            suggestedLastName: contact.name.split(' ').slice(1).join(' ') || undefined
          }
        }))

      return suggestions
    } catch (error) {
      logger.error('Failed to get contact suggestions', { error })
      return []
    }
  }

  async getContactDetail(suggestionId: string): Promise<ContactDetail> {
    if (!suggestionId) {
      throw new Error('Contact ID is required')
    }

    // For demo purposes, return mock detailed data
    // In real implementation, this would fetch and analyze specific contact interactions
    const mockDetail: ContactDetail = {
      id: suggestionId,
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

    return mockDetail
  }

  async syncContactInteractions(): Promise<SyncResult> {
    try {
      if (!this.emailMatcher) {
        return {
          success: false,
          contactsUpdated: 0,
          interactionsCreated: 0,
          errors: ['Email matcher not initialized'],
          message: 'Sync failed'
        }
      }

      const userEmail = await this.getUserEmail()
      if (!userEmail) {
        return {
          success: false,
          contactsUpdated: 0,
          interactionsCreated: 0,
          errors: ['User email not available'],
          message: 'Sync failed'
        }
      }

      let contactsUpdated = 0
      let interactionsCreated = 0
      const errors: string[] = []

      try {
        // Sync email interactions
        const messages = await this.getRecentMessages(50)
        for (const message of messages) {
          const contacts = await this.emailMatcher.findContactsByEmail([message.from])
          
          for (const { contact } of contacts) {
            try {
              const interaction = {
                contact_id: contact.id,
                interaction_type: message.from === userEmail ? 'email_sent' : 'email_received',
                interaction_date: message.date,
                metadata: {
                  subject: message.subject,
                  from: message.from,
                  to: message.to,
                  snippet: message.snippet
                }
              }
              
              await this.emailMatcher.recordInteraction(interaction)
              interactionsCreated++
            } catch (error) {
              errors.push(`Failed to record email interaction: ${error}`)
            }
          }
        }

        contactsUpdated = Math.floor(interactionsCreated / 2) // Approximate

        // Sync calendar interactions
        const events = await this.getRecentCalendarEvents(20)
        for (const event of events) {
          for (const attendeeEmail of event.attendees) {
            const contacts = await this.emailMatcher.findContactsByEmail([attendeeEmail])
            
            for (const { contact } of contacts) {
              try {
                const interaction = {
                  contact_id: contact.id,
                  interaction_type: 'meeting',
                  interaction_date: event.start,
                  metadata: {
                    title: event.summary,
                    attendees: event.attendees
                  }
                }
                
                await this.emailMatcher.recordInteraction(interaction)
                interactionsCreated++
              } catch (error) {
                errors.push(`Failed to record meeting interaction: ${error}`)
              }
            }
          }
        }

        return {
          success: true,
          contactsUpdated,
          interactionsCreated,
          errors,
          message: errors.length > 0 ? 'Sync completed with errors' : 'Sync completed successfully'
        }

      } catch (error) {
        return {
          success: false,
          contactsUpdated: 0,
          interactionsCreated: 0,
          errors: [`Email sync failed: ${error}`],
          message: 'Sync failed'
        }
      }
    } catch (error) {
      return {
        success: false,
        contactsUpdated: 0,
        interactionsCreated: 0,
        errors: [`Sync failed: ${error}`],
        message: 'Sync failed'
      }
    }
  }

  async getUserEmail(): Promise<string | null> {
    try {
      if (!this.gmail) return null
      
      const profile = await this.gmail.users.getProfile({ userId: 'me' })
      return profile.data.emailAddress
    } catch (error) {
      logger.error('Failed to get user email', { error })
      return null
    }
  }

  setBiometricService(biometricService: any, userId: string): void {
    try {
      this.secureStorage.setBiometricService(biometricService)
      this.secureStorage.setUserId(userId)
    } catch (error) {
      logger.error('Failed to set biometric service', { error })
    }
  }

  async shutdown(): Promise<void> {
    try {
      if (this.oauthServer) {
        this.oauthServer.close()
        this.oauthServer = null
      }
    } catch (error) {
      logger.error('Error during Gmail service shutdown', { error })
    }
  }

  private async loadStoredCredentials(): Promise<void> {
    try {
      const stored = await this.secureStorage.getCredentials('oauth-tokens')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (this.isValidStoredCredentials(parsed)) {
          this.credentials = parsed
          if (this.oauth2Client) {
            this.oauth2Client.setCredentials(parsed)
          }
        } else {
          await this.clearInvalidCredentials()
        }
      }
    } catch (error) {
      logger.error('Failed to load stored credentials', { error })
    }
  }

  private isValidStoredCredentials(credentials: any): boolean {
    return credentials && 
           credentials.access_token &&
           credentials.refresh_token &&
           credentials.token_type &&
           credentials.expiry_date
  }

  private async clearInvalidCredentials(): Promise<void> {
    await this.secureStorage.deleteCredentials('oauth-tokens')
    this.credentials = null
    if (this.oauth2Client) {
      this.oauth2Client.setCredentials({})
    }
  }

  private async refreshTokens(): Promise<void> {
    if (!this.oauth2Client || !this.credentials?.refresh_token) {
      throw new Error('Cannot refresh tokens - no refresh token available')
    }

    try {
      const { credentials } = await this.oauth2Client.refreshAccessToken()
      this.credentials = { ...this.credentials, ...credentials }
      this.oauth2Client.setCredentials(this.credentials)
      
      const credentialsToStore = {
        ...this.credentials,
        saved_at: Date.now(),
        version: '1.0'
      }
      
      await this.secureStorage.setCredentials('oauth-tokens', JSON.stringify(credentialsToStore))
    } catch (error) {
      logger.error('Failed to refresh tokens', { error })
      await this.clearInvalidCredentials()
      throw error
    }
  }

  private extractEmailFromAddress(address: string): string | null {
    const match = address.match(/<(.+)>/) || address.match(/([^\s@]+@[^\s@]+\.[^\s@]+)/)
    return match ? match[1] || match[0] : null
  }

  private extractNameFromAddress(address: string): string | null {
    const match = address.match(/^([^<]+)</)
    return match ? match[1].trim().replace(/"/g, '') : null
  }

  private extractCompanyFromEmail(email: string): string | undefined {
    const domain = email.split('@')[1]
    if (!domain) return undefined
    
    const companyName = domain.split('.')[0]
    return companyName.charAt(0).toUpperCase() + companyName.slice(1)
  }

  private isAutomatedEmail(email: string): boolean {
    const automatedPatterns = [
      /^noreply/i,
      /^no-reply/i,
      /^donotreply/i,
      /^support@/i,
      /^admin@/i,
      /^system@/i,
      /^notifications@/i,
      /^alerts@/i
    ]
    
    return automatedPatterns.some(pattern => pattern.test(email))
  }
}
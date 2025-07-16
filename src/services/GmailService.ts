import { google } from 'googleapis'
import { OAuth2Client } from 'google-auth-library'
import { SecureStorage } from './secureStorage'
import { ContactEmailMatcher } from './ContactEmailMatcher'
import { logger } from '../utils/logger'
import { BaseService } from './BaseService'
import { ServiceResult } from '../types/services'
import LLMContactAnalyzer, { 
  EnhancedContactData, 
  EmailContext, 
  CalendarEventContext,
  ContactRelevanceAnalysis
} from './LLMContactAnalyzer'
import PromptManager from './PromptManager'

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
  // Enhanced LLM-powered fields
  relevanceScore?: number
  relationshipType?: string
  suggestedAction?: string
  analysisMetadata?: {
    businessRelevance: number
    engagementQuality: number
    keyIndicators: string[]
    confidence: number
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
  private llmAnalyzer: LLMContactAnalyzer | null = null
  private promptManager: PromptManager | null = null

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
    
    // Initialize LLM components for enhanced analysis
    try {
      this.promptManager = new PromptManager()
      await this.promptManager.initialize()
      
      // Get AI service for LLM analysis
      const AIServiceModule = await import('./AIService')
      const aiService = AIServiceModule.default ? new AIServiceModule.default() : null
      
      if (aiService) {
        await aiService.initialize()
        this.llmAnalyzer = new LLMContactAnalyzer(this.promptManager, aiService)
        await this.llmAnalyzer.initialize()
        logger.info('Gmail service initialized with LLM analysis capabilities')
      } else {
        logger.warn('AI service not available, Gmail will use basic relevance scoring')
      }
    } catch (error) {
      logger.warn('Failed to initialize LLM analysis for Gmail service', { 
        error: error instanceof Error ? error.message : String(error)
      })
      // Continue without LLM analysis
    }
    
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

      // Build contact interaction map with enhanced data collection
      const contactMap = new Map<string, {
        name: string
        email: string
        frequency: number
        lastContact: Date
        source: 'gmail' | 'calendar'
        company?: string
        messages: any[]
        calendarEvents: any[]
      }>()

      // Process messages with enhanced tracking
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
            existing.messages.push(message)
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
              company,
              messages: [message],
              calendarEvents: []
            })
          }
        }
      }

      // Process calendar events with enhanced tracking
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
            existing.calendarEvents.push(event)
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
              company,
              messages: [],
              calendarEvents: [event]
            })
          }
        }
      }

      // Filter to contacts with multiple interactions
      const candidateContacts = Array.from(contactMap.values())
        .filter(contact => contact.frequency >= 2)

      // Enhanced LLM-powered analysis if available
      let enhancedSuggestions: ContactSuggestion[]

      if (this.llmAnalyzer) {
        logger.info('Using LLM analysis for contact suggestions', {
          candidateCount: candidateContacts.length
        })

        enhancedSuggestions = await Promise.all(
          candidateContacts.map(async (contact) => {
            try {
              // Gather enhanced contact data
              const enhancedData = await this.gatherEnhancedContactData(contact, userEmail)
              
              // Analyze with LLM
              const analysis = await this.llmAnalyzer!.analyzeContactRelevance(enhancedData)
              
              return {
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
                },
                // LLM-enhanced fields
                relevanceScore: analysis.priority_score,
                relationshipType: analysis.relationship_type,
                suggestedAction: analysis.suggested_action,
                analysisMetadata: {
                  businessRelevance: analysis.business_relevance,
                  engagementQuality: analysis.engagement_quality,
                  keyIndicators: analysis.key_indicators,
                  confidence: analysis.confidence
                }
              }
            } catch (error) {
              logger.warn('LLM analysis failed for contact, using fallback', { 
                contact: contact.email, 
                error: error instanceof Error ? error.message : String(error)
              })
              
              // Fallback to basic scoring
              return {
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
                },
                relevanceScore: this.calculateFallbackScore(contact),
                relationshipType: 'unknown',
                suggestedAction: 'add_to_contacts'
              }
            }
          })
        )

        // Sort by LLM-calculated relevance score and filter out 'skip' suggestions
        enhancedSuggestions = enhancedSuggestions
          .filter(s => s.suggestedAction !== 'skip')
          .sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0))
          .slice(0, 10)

        logger.info('LLM-enhanced contact suggestions generated', {
          totalAnalyzed: candidateContacts.length,
          suggestionsReturned: enhancedSuggestions.length,
          averageRelevanceScore: enhancedSuggestions.reduce((sum, s) => sum + (s.relevanceScore || 0), 0) / enhancedSuggestions.length
        })

      } else {
        // Fallback to frequency-based sorting
        logger.info('Using fallback frequency-based suggestions (LLM not available)')
        
        enhancedSuggestions = candidateContacts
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
            },
            relevanceScore: this.calculateFallbackScore(contact),
            relationshipType: 'unknown',
            suggestedAction: 'add_to_contacts'
          }))
      }

      return enhancedSuggestions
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
                interaction_type: (message.from === userEmail ? 'email_sent' : 'email_received') as 'email_sent' | 'email_received',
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
                  interaction_type: 'meeting' as 'meeting',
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
      /^do-not-reply/i,
      /^newsletter/i,
      /^support@/i,
      /^admin@/i,
      /^system@/i,
      /^notifications@/i,
      /^alerts@/i,
      /^info@/i,
      /^mailer@/i,
      /^bounce@/i
    ]
    
    return automatedPatterns.some(pattern => pattern.test(email))
  }

  /**
   * Gather enhanced contact data for LLM analysis
   */
  private async gatherEnhancedContactData(
    contact: any,
    userEmail: string
  ): Promise<EnhancedContactData> {
    const daysSinceLastContact = Math.floor(
      (Date.now() - contact.lastContact.getTime()) / (1000 * 60 * 60 * 24)
    )

    // Process email contexts
    const emailContexts: EmailContext[] = []
    for (const message of contact.messages.slice(0, 20)) { // Limit to 20 most recent
      try {
        let emailContext: EmailContext
        
        if (this.llmAnalyzer) {
          // Use LLM for classification if available
          const classification = await this.llmAnalyzer.classifyEmail(
            message.subject,
            message.snippet,
            this.extractDomainFromEmail(message.from),
            false // TODO: Check for attachments
          )
          
          emailContext = {
            subject: message.subject,
            snippet: message.snippet,
            direction: message.from.toLowerCase().includes(contact.email.toLowerCase()) ? 'received' : 'sent',
            emailType: classification.email_type,
            urgencyLevel: classification.urgency_level,
            sentimentTone: classification.sentiment_tone,
            requiresResponse: classification.requires_response,
            hasAttachments: false, // TODO: Implement attachment detection
            fromDomain: this.extractDomainFromEmail(message.from)
          }
        } else {
          // Fallback to basic classification
          emailContext = {
            subject: message.subject,
            snippet: message.snippet,
            direction: message.from.toLowerCase().includes(contact.email.toLowerCase()) ? 'received' : 'sent',
            emailType: this.classifyEmailBasic(message.subject, message.snippet),
            urgencyLevel: this.detectUrgencyBasic(message.subject),
            sentimentTone: 'neutral',
            requiresResponse: true,
            hasAttachments: false,
            fromDomain: this.extractDomainFromEmail(message.from)
          }
        }
        
        emailContexts.push(emailContext)
      } catch (error) {
        logger.warn('Failed to process email context', { 
          messageId: message.id, 
          error: error instanceof Error ? error.message : String(error)
        })
      }
    }

    // Process calendar events
    const calendarEvents: CalendarEventContext[] = contact.calendarEvents.slice(0, 10).map((event: any) => ({
      summary: event.summary,
      attendeeCount: event.attendees?.length || 0,
      date: event.start.toISOString(),
      duration: undefined, // TODO: Calculate from start/end
      isRecurring: false // TODO: Detect recurring events
    }))

    // Calculate relationship signals
    const relationshipSignals = this.llmAnalyzer?.calculateRelationshipSignals(emailContexts, userEmail) || {
      responseRate: 50,
      initiationRate: 30,
      meetingFrequency: calendarEvents.length,
      projectCollaboration: false,
      personalConnection: false,
      avgResponseTime: 24,
      avgThreadDepth: 2,
      businessHoursPercent: 75,
      weekendCommunication: 10
    }

    return {
      email: contact.email,
      name: contact.name,
      frequency: contact.frequency,
      lastContact: contact.lastContact,
      daysSinceLastContact,
      emailContexts,
      calendarEvents,
      relationshipSignals
    }
  }

  /**
   * Calculate fallback relevance score when LLM is not available
   */
  private calculateFallbackScore(contact: any): number {
    const frequencyScore = Math.min(contact.frequency / 10, 1) // Normalize to 0-1
    const daysSinceLastContact = Math.floor(
      (Date.now() - contact.lastContact.getTime()) / (1000 * 60 * 60 * 24)
    )
    const recencyScore = Math.max(0, 1 - (daysSinceLastContact / 30)) // Decay over 30 days
    
    return (frequencyScore * 0.6) + (recencyScore * 0.4)
  }

  /**
   * Basic email classification when LLM is not available
   */
  private classifyEmailBasic(subject: string, snippet: string): string {
    const lowerSubject = subject.toLowerCase()
    const lowerSnippet = snippet.toLowerCase()

    // Check for automated/marketing content patterns
    if (lowerSubject.includes('newsletter') || lowerSubject.includes('unsubscribe') || 
        lowerSubject.includes('promotion') || lowerSubject.includes('offer')) {
      return 'marketing'
    }
    if (lowerSubject.includes('meeting') || lowerSubject.includes('calendar') || lowerSubject.includes('invite')) {
      return 'business_meeting'
    }
    if (lowerSubject.includes('project') || lowerSubject.includes('task') || lowerSubject.includes('work')) {
      return 'business_project'
    }
    if (lowerSubject.includes('invoice') || lowerSubject.includes('contract') || lowerSubject.includes('agreement')) {
      return 'business_formal'
    }
    return 'business_casual'
  }

  /**
   * Basic urgency detection
   */
  private detectUrgencyBasic(subject: string): string {
    const lowerSubject = subject.toLowerCase()
    
    if (lowerSubject.includes('urgent') || lowerSubject.includes('asap') || lowerSubject.includes('emergency')) {
      return 'high'
    }
    if (lowerSubject.includes('fyi') || lowerSubject.includes('update') || lowerSubject.includes('heads up')) {
      return 'low'
    }
    return 'medium'
  }

  /**
   * Extract domain from email address
   */
  private extractDomainFromEmail(email: string): string {
    const match = email.match(/@([^>]+)/)
    return match ? match[1] : ''
  }
}
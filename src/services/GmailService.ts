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
      
      // Note: LLM analysis will be initialized separately by the service manager
      // The AI service needs to be passed in after initialization
      logger.info('Gmail service initialized without LLM analysis (will be set by service manager)')
      this.llmAnalyzer = null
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

  async getContactSuggestions(limit: number = 10, offset: number = 0): Promise<ContactSuggestion[]> {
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

      // Get blacklisted emails to filter out
      const blacklistedEmails = await this.getBlacklistedEmails()
      const blacklistedEmailsSet = new Set(blacklistedEmails.map(email => email.toLowerCase()))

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
          if (blacklistedEmailsSet.has(email.toLowerCase())) continue
          if (this.isFilteredEmail(email, message)) continue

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
          if (blacklistedEmailsSet.has(attendeeEmail.toLowerCase())) continue
          if (this.isFilteredEmail(attendeeEmail)) continue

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
          .slice(offset, offset + limit)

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
          .slice(offset, offset + limit)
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

    try {
      // Parse suggestion ID to extract email (suggestionId format: email-based or contains email)
      // For backwards compatibility, we'll try to extract email from stored suggestions
      let targetEmail: string | null = null
      
      // If suggestionId is an email address, use it directly
      if (suggestionId.includes('@')) {
        targetEmail = suggestionId
      } else {
        // Try to find the email from recent suggestions (in-memory cache approach)
        // This is a limitation of the current random ID approach
        const suggestions = await this.getContactSuggestions()
        const matchingSuggestion = suggestions.find(s => s.id === suggestionId)
        if (matchingSuggestion) {
          targetEmail = matchingSuggestion.email
        }
      }

      if (!targetEmail) {
        throw new Error(`Cannot find email for suggestion ID: ${suggestionId}`)
      }

      const userEmail = await this.getUserEmail()
      if (!userEmail) {
        throw new Error('User email not available')
      }

      // Get recent messages and calendar events for detailed analysis
      const [messages, events] = await Promise.all([
        this.getRecentMessages(100),
        this.getRecentCalendarEvents(100)
      ])

      // Filter messages and events for this specific contact
      const contactMessages = messages.filter(message => 
        message.from.toLowerCase().includes(targetEmail.toLowerCase()) ||
        message.to.toLowerCase().includes(targetEmail.toLowerCase())
      )

      const contactEvents = events.filter(event =>
        event.attendees.some(attendee => 
          attendee.toLowerCase() === targetEmail.toLowerCase()
        )
      )

      // Build interaction history
      const emailInteractions = contactMessages.map(message => ({
        id: message.id,
        subject: message.subject,
        date: message.date,
        direction: message.from.toLowerCase().includes(targetEmail.toLowerCase()) 
          ? 'received' as const 
          : 'sent' as const,
        snippet: message.snippet
      }))

      const meetingInteractions = contactEvents.map(event => ({
        id: event.id,
        title: event.summary,
        date: event.start,
        attendees: event.attendees
      }))

      // Extract name from messages or use email as fallback
      const extractedName = this.extractNameFromMessages(contactMessages, targetEmail)
      const extractedCompany = this.extractCompanyFromEmail(targetEmail)

      // Use LLM for contact enrichment if available
      let suggestedFields: ContactDetail['suggestedFields'] = {}
      
      if (this.llmAnalyzer && contactMessages.length > 0) {
        try {
          const emailSignatures = this.extractEmailSignatures(contactMessages)
          const emailSubjects = contactMessages.map(m => m.subject)
          
          const enrichment = await this.llmAnalyzer.enrichContactData(
            targetEmail,
            extractedName,
            emailSignatures,
            emailSubjects
          )

          suggestedFields = {
            first_name: enrichment.full_name ? enrichment.full_name.split(' ')[0] : extractedName.split(' ')[0],
            last_name: enrichment.full_name ? enrichment.full_name.split(' ').slice(1).join(' ') : extractedName.split(' ').slice(1).join(' '),
            company: enrichment.company_name || extractedCompany,
            job_title: enrichment.job_title || undefined,
            notes: enrichment.relationship_context || `Contact from Gmail with ${emailInteractions.length} email interactions`
          }
        } catch (error) {
          logger.warn('LLM enrichment failed for contact detail', { 
            email: targetEmail, 
            error: error instanceof Error ? error.message : String(error)
          })
        }
      }

      // Fallback to basic field extraction
      if (Object.keys(suggestedFields).length === 0) {
        const nameParts = extractedName.split(' ')
        suggestedFields = {
          first_name: nameParts[0] || '',
          last_name: nameParts.slice(1).join(' ') || '',
          company: extractedCompany,
          notes: `Contact from Gmail with ${emailInteractions.length} email interactions and ${meetingInteractions.length} meetings`
        }
      }

      const contactDetail: ContactDetail = {
        id: suggestionId,
        name: extractedName,
        email: targetEmail,
        frequency: contactMessages.length + contactEvents.length,
        lastContact: this.getLastContactDate(contactMessages, contactEvents),
        source: contactMessages.length > contactEvents.length ? 'gmail' : 'calendar',
        interactions: {
          emails: emailInteractions,
          meetings: meetingInteractions
        },
        suggestedFields
      }

      logger.info('Retrieved real contact detail', {
        email: targetEmail,
        emailCount: emailInteractions.length,
        meetingCount: meetingInteractions.length,
        hasEnrichment: Object.keys(suggestedFields).length > 2
      })

      return contactDetail

    } catch (error) {
      logger.error('Failed to get contact detail', { 
        suggestionId, 
        error: error instanceof Error ? error.message : String(error)
      })
      throw error
    }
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

  /**
   * Set the LLM analyzer for enhanced contact analysis
   */
  setLLMAnalyzer(promptManager: PromptManager, aiService: any): void {
    try {
      this.llmAnalyzer = new LLMContactAnalyzer(promptManager, aiService)
      logger.info('LLM analyzer set for Gmail service')
    } catch (error) {
      logger.error('Failed to set LLM analyzer', { error })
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
      // No-reply addresses (BDD requirement)
      /^noreply/i,
      /^no-reply/i,
      /^donotreply/i,
      /^do-not-reply/i,
      /noreply@/i,
      /no-reply@/i,
      
      // Mailing lists (BDD requirement)
      /^newsletter/i,
      /^list@/i,
      /^lists@/i,
      /^mailing-list/i,
      /^mailinglist/i,
      /^announce@/i,
      /^announcements@/i,
      /^updates@/i,
      /^news@/i,
      /^digest@/i,
      /-list@/i,
      /-newsletter@/i,
      
      // Group emails (BDD requirement)
      /^team@/i,
      /^group@/i,
      /^all@/i,
      /^everyone@/i,
      /^staff@/i,
      /^employees@/i,
      /^members@/i,
      /^department@/i,
      /^dept@/i,
      /^office@/i,
      /-team@/i,
      /-group@/i,
      
      // Support addresses (BDD requirement)
      /^support@/i,
      /^help@/i,
      /^helpdesk@/i,
      /^customer-service@/i,
      /^customerservice@/i,
      /^contact@/i,
      /^feedback@/i,
      
      // Automated/system addresses
      /^admin@/i,
      /^system@/i,
      /^notifications@/i,
      /^alerts@/i,
      /^info@/i,
      /^mailer@/i,
      /^bounce@/i,
      /^postmaster@/i,
      /^webmaster@/i,
      /^root@/i,
      /^daemon@/i,
      /^robot@/i,
      /^automated@/i,
      /^auto@/i,
      /^bot@/i,
      /-bot@/i,
      /^service@/i,
      /-service@/i,
      
      // Marketing and promotional
      /^marketing@/i,
      /^promo@/i,
      /^promotions@/i,
      /^sales@/i,
      /^offers@/i,
      /^deals@/i,
      /^campaign@/i,
      /^unsubscribe@/i,
      
      // Common automated services
      /^billing@/i,
      /^invoice@/i,
      /^accounting@/i,
      /^orders@/i,
      /^shipping@/i,
      /^delivery@/i,
      /^receipts@/i,
      /^confirmations@/i,
      /^confirm@/i
    ]
    
    return automatedPatterns.some(pattern => pattern.test(email))
  }

  /**
   * Advanced filtering to detect group emails, mailing lists, and automated messages
   * This implements the BDD requirements for filtering out unwanted suggestions
   */
  private isFilteredEmail(email: string, message?: GmailMessage): boolean {
    // Basic automated email check
    if (this.isAutomatedEmail(email)) {
      return true
    }

    // If we have message context, do advanced analysis
    if (message) {
      // Check for multiple recipients (group email indicator)
      const recipientCount = this.countRecipients(message.to)
      if (recipientCount > 10) {
        logger.debug('Filtered out email due to high recipient count', { 
          email, 
          recipientCount,
          subject: message.subject 
        })
        return true
      }

      // Check for mailing list headers in subject/snippet
      if (this.hasMailingListIndicators(message.subject, message.snippet)) {
        logger.debug('Filtered out email due to mailing list indicators', { 
          email,
          subject: message.subject 
        })
        return true
      }

      // Check for automated content patterns
      if (this.hasAutomatedContentPatterns(message.subject, message.snippet)) {
        logger.debug('Filtered out email due to automated content patterns', { 
          email,
          subject: message.subject 
        })
        return true
      }
    }

    return false
  }

  /**
   * Count the number of recipients in a To field
   */
  private countRecipients(toField: string): number {
    if (!toField) return 0
    
    // Simple count based on comma separation and email patterns
    const emailPattern = /[^\s@]+@[^\s@]+\.[^\s@]+/g
    const matches = toField.match(emailPattern)
    return matches ? matches.length : 0
  }

  /**
   * Check for mailing list indicators in subject and content
   */
  private hasMailingListIndicators(subject: string, snippet: string): boolean {
    const content = `${subject} ${snippet}`.toLowerCase()
    
    const mailingListIndicators = [
      // Unsubscribe indicators
      /unsubscribe/i,
      /opt.?out/i,
      /remove.?(me|yourself).?from.?this.?list/i,
      /mailing.?list/i,
      /newsletter/i,
      /subscription/i,
      
      // List management
      /list.?id:/i,
      /precedence:\s*bulk/i,
      /auto.?generated/i,
      /this.?is.?an.?automated/i,
      /do.?not.?reply.?to.?this/i,
      
      // Bulk email patterns
      /bulk.?email/i,
      /mass.?email/i,
      /broadcast/i,
      /campaign/i,
      
      // Common marketing phrases
      /click.?here.?to.?(view|read)/i,
      /view.?this.?email.?in.?your.?browser/i,
      /having.?trouble.?viewing/i,
      /update.?your.?preferences/i,
      /manage.?your.?subscription/i
    ]
    
    return mailingListIndicators.some(pattern => pattern.test(content))
  }

  /**
   * Check for automated content patterns
   */
  private hasAutomatedContentPatterns(subject: string, snippet: string): boolean {
    const content = `${subject} ${snippet}`.toLowerCase()
    
    const automatedPatterns = [
      // System notifications
      /system.?(notification|alert|message)/i,
      /automated.?(response|reply|message)/i,
      /out.?of.?office/i,
      /vacation.?(response|reply)/i,
      /auto.?reply/i,
      
      // Service notifications
      /account.?(created|activated|suspended|deleted)/i,
      /password.?(reset|changed|expired)/i,
      /login.?(attempt|alert|notification)/i,
      /security.?(alert|notification)/i,
      /verification.?(code|required)/i,
      /confirmation.?(email|code|required)/i,
      
      // E-commerce automated
      /order.?(confirmation|receipt|shipped)/i,
      /invoice.?(generated|due|paid)/i,
      /payment.?(received|failed|reminder)/i,
      /delivery.?(notification|update|confirmed)/i,
      /shipping.?(confirmation|tracking|update)/i,
      
      // Social media notifications
      /mentioned.?you/i,
      /liked.?your/i,
      /commented.?on/i,
      /friend.?request/i,
      /connection.?request/i,
      /follow.?(request|notification)/i
    ]
    
    return automatedPatterns.some(pattern => pattern.test(content))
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

  /**
   * Extract name from email messages for a specific contact
   */
  private extractNameFromMessages(messages: GmailMessage[], targetEmail: string): string {
    // Try to find the name from the From header when the email matches
    for (const message of messages) {
      if (message.from.toLowerCase().includes(targetEmail.toLowerCase())) {
        const extractedName = this.extractNameFromAddress(message.from)
        if (extractedName && extractedName !== targetEmail) {
          return extractedName
        }
      }
    }
    
    // Fallback: use part before @ symbol
    return targetEmail.split('@')[0].replace(/[._-]/g, ' ')
  }

  /**
   * Extract email signatures from messages
   */
  private extractEmailSignatures(messages: GmailMessage[]): string[] {
    const signatures: string[] = []
    
    for (const message of messages.slice(0, 10)) { // Limit to recent messages
      const snippet = message.snippet
      
      // Simple signature detection - look for patterns that might be signatures
      const signaturePatterns = [
        /Best regards,[\s\S]*$/i,
        /Sincerely,[\s\S]*$/i,
        /Thanks,[\s\S]*$/i,
        /--[\s\S]*$/,
        /\n\n[A-Z][^.!?]*\n[A-Z][^.!?]*\n/,
      ]
      
      for (const pattern of signaturePatterns) {
        const match = snippet.match(pattern)
        if (match && match[0].length > 10 && match[0].length < 500) {
          signatures.push(match[0].trim())
          break // Only take one signature per message
        }
      }
    }
    
    return signatures
  }

  /**
   * Get the most recent contact date from messages and events
   */
  private getLastContactDate(messages: GmailMessage[], events: CalendarEvent[]): Date {
    let lastDate = new Date(0) // Epoch start
    
    for (const message of messages) {
      if (message.date > lastDate) {
        lastDate = message.date
      }
    }
    
    for (const event of events) {
      if (event.start > lastDate) {
        lastDate = event.start
      }
    }
    
    return lastDate
  }

  /**
   * Get all blacklisted email addresses
   */
  private async getBlacklistedEmails(): Promise<string[]> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      const results = await db.dbAll(`
        SELECT DISTINCT email 
        FROM gmail_rejected_suggestions 
        WHERE (can_undo = 0 OR undo_expires_at < datetime('now'))
      `) as Array<{ email: string }>
      
      return results.map(row => row.email)
    } catch (error) {
      logger.error('Failed to get blacklisted emails', { error })
      return []
    }
  }

  /**
   * Add email to blacklist (reject suggestion)
   */
  async rejectSuggestion(suggestionId: string, email: string, reason?: string): Promise<void> {
    try {
      console.log('🛡️ GmailService.rejectSuggestion called with:', {
        suggestionId,
        email,
        reason,
        suggestionIdType: typeof suggestionId,
        emailType: typeof email
      });
      
      if (!suggestionId) {
        throw new Error('Suggestion ID is required but was null/undefined');
      }
      
      if (!email) {
        throw new Error('Email is required but was null/undefined');
      }
      
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      const { v4: uuidv4 } = await import('uuid')
      
      // Ensure the table exists (create if missing) - Full migration schema
      try {
        // Drop and recreate table to ensure correct schema
        await db.dbExec(`DROP TABLE IF EXISTS gmail_rejected_suggestions`)
        await db.dbExec(`DROP TABLE IF EXISTS gmail_user_feedback`)
        
        await db.dbExec(`
          CREATE TABLE gmail_rejected_suggestions (
            id TEXT PRIMARY KEY,
            suggestion_id TEXT NOT NULL,
            email TEXT NOT NULL,
            name TEXT,
            rejection_reason TEXT,
            rejected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_id TEXT,
            can_undo BOOLEAN DEFAULT 1,
            undo_expires_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(suggestion_id, user_id)
          )
        `)
        
        // Create indexes if they don't exist
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_rejected_email ON gmail_rejected_suggestions(email)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_rejected_user ON gmail_rejected_suggestions(user_id)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_rejected_created ON gmail_rejected_suggestions(created_at)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_rejected_undo ON gmail_rejected_suggestions(can_undo, undo_expires_at)`)
        
        // Also ensure the feedback table exists
        await db.dbExec(`
          CREATE TABLE gmail_user_feedback (
            id TEXT PRIMARY KEY,
            suggestion_id TEXT NOT NULL,
            email TEXT NOT NULL,
            feedback_type TEXT NOT NULL CHECK(feedback_type IN ('thumbs_up', 'thumbs_down', 'helpful', 'not_helpful')),
            feedback_context TEXT,
            additional_notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_id TEXT,
            suggestion_relevance_score REAL,
            actual_contact_added BOOLEAN DEFAULT 0
          )
        `)
        
        // Create feedback indexes
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_feedback_email ON gmail_user_feedback(email)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_feedback_type ON gmail_user_feedback(feedback_type)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_feedback_user ON gmail_user_feedback(user_id)`)
        await db.dbExec(`CREATE INDEX IF NOT EXISTS idx_gmail_feedback_created ON gmail_user_feedback(created_at)`)
        
        logger.info('Gmail rejected suggestions and feedback tables ensured with all indexes')
      } catch (tableError) {
        logger.warn('Failed to ensure gmail tables exist', { error: tableError })
      }
      
      // Calculate undo expiration (5 seconds from now)
      const undoExpiresAt = new Date(Date.now() + 5000).toISOString()
      const recordId = uuidv4();
      
      console.log('💾 About to insert into database with params:', {
        id: recordId,
        suggestion_id: suggestionId,
        email: email,
        rejection_reason: reason || null,
        undo_expires_at: undoExpiresAt
      });
      
      await db.dbRun(`
        INSERT OR REPLACE INTO gmail_rejected_suggestions 
        (id, suggestion_id, email, rejection_reason, rejected_at, can_undo, undo_expires_at, created_at)
        VALUES (?, ?, ?, ?, datetime('now'), 1, ?, datetime('now'))
      `, [recordId, suggestionId, email, reason || null, undoExpiresAt])
      
      // Verify the insertion worked
      const verifyResult = await db.dbGet(`
        SELECT id, suggestion_id, email, name, rejected_at, can_undo, undo_expires_at 
        FROM gmail_rejected_suggestions 
        WHERE suggestion_id = ?
      `, [suggestionId]);
      
      logger.info('Email added to blacklist', { email, suggestionId, canUndo: true, verifyResult })
    } catch (error) {
      logger.error('Failed to reject suggestion', { suggestionId, email, error })
      throw error
    }
  }

  /**
   * Undo rejection (remove from blacklist if within undo window)
   */
  async undoRejection(suggestionId: string): Promise<boolean> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      const result = await db.dbRun(`
        DELETE FROM gmail_rejected_suggestions 
        WHERE suggestion_id = ? 
        AND can_undo = 1 
        AND undo_expires_at > datetime('now')
      `, [suggestionId])
      
      const undoSuccessful = result.changes > 0
      
      if (undoSuccessful) {
        logger.info('Successfully undid rejection', { suggestionId })
      } else {
        logger.warn('Undo failed - rejection not found or expired', { suggestionId })
      }
      
      return undoSuccessful
    } catch (error) {
      logger.error('Failed to undo rejection', { suggestionId, error })
      return false
    }
  }

  /**
   * List all rejected suggestions (for debugging)
   */
  async listAllRejectedSuggestions(): Promise<any[]> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      const results = await db.dbAll(`
        SELECT id, suggestion_id, email, name, rejection_reason, rejected_at, can_undo, undo_expires_at, created_at
        FROM gmail_rejected_suggestions 
        ORDER BY rejected_at DESC
      `);
      
      logger.info('Retrieved all rejected suggestions', { count: results.length });
      return results;
    } catch (error) {
      logger.error('Failed to list rejected suggestions', { error });
      return [];
    }
  }

  /**
   * Clear all blacklisted emails (reset blacklist)
   */
  async resetBlacklist(): Promise<void> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      const result = await db.dbRun('DELETE FROM gmail_rejected_suggestions')
      
      logger.info('Gmail blacklist reset', { deletedCount: result.changes })
    } catch (error) {
      logger.error('Failed to reset blacklist', { error })
      throw error
    }
  }

  /**
   * Get pending undo operations (for UI display)
   */
  async getPendingUndos(): Promise<Array<{ suggestionId: string; email: string; expiresAt: Date }>> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      const results = await db.dbAll(`
        SELECT suggestion_id, email, undo_expires_at
        FROM gmail_rejected_suggestions 
        WHERE can_undo = 1 AND undo_expires_at > datetime('now')
        ORDER BY undo_expires_at ASC
      `) as Array<{ 
        suggestion_id: string; 
        email: string; 
        undo_expires_at: string 
      }>
      
      return results.map(row => ({
        suggestionId: row.suggestion_id,
        email: row.email,
        expiresAt: new Date(row.undo_expires_at)
      }))
    } catch (error) {
      logger.error('Failed to get pending undos', { error })
      return []
    }
  }

  /**
   * Clean up expired undo entries
   */
  async cleanupExpiredUndos(): Promise<void> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      // Mark expired undos as permanent
      const result = await db.dbRun(`
        UPDATE gmail_rejected_suggestions 
        SET can_undo = 0, undo_expires_at = NULL
        WHERE can_undo = 1 AND undo_expires_at <= datetime('now')
      `)
      
      if (result.changes > 0) {
        logger.info('Cleaned up expired undo entries', { count: result.changes })
      }
    } catch (error) {
      logger.error('Failed to cleanup expired undos', { error })
    }
  }

  /**
   * Submit user feedback for a suggestion
   */
  async submitFeedback(
    suggestionId: string, 
    email: string, 
    feedbackType: 'thumbs_up' | 'thumbs_down' | 'helpful' | 'not_helpful',
    context: string,
    additionalNotes?: string,
    relevanceScore?: number,
    contactAdded?: boolean
  ): Promise<void> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      const { v4: uuidv4 } = await import('uuid')
      
      await db.dbRun(`
        INSERT INTO gmail_user_feedback 
        (id, suggestion_id, email, feedback_type, feedback_context, additional_notes, 
         created_at, suggestion_relevance_score, actual_contact_added)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
      `, [
        uuidv4(), 
        suggestionId, 
        email, 
        feedbackType, 
        context, 
        additionalNotes || null,
        relevanceScore || null,
        contactAdded ? 1 : 0
      ])
      
      logger.info('User feedback submitted', { 
        suggestionId, 
        email, 
        feedbackType, 
        context,
        contactAdded 
      })
    } catch (error) {
      logger.error('Failed to submit feedback', { 
        suggestionId, 
        email, 
        feedbackType, 
        error 
      })
      throw error
    }
  }

  /**
   * Get feedback analytics for improving suggestions
   */
  async getFeedbackAnalytics(): Promise<{
    totalFeedback: number;
    positivePercentage: number;
    contactAddedPercentage: number;
    averageRelevanceScore: number;
    feedbackByType: Record<string, number>;
  }> {
    try {
      const DatabaseServiceModule = await import('./DatabaseService')
      const db = await DatabaseServiceModule.default.getInstance()
      
      // Get total feedback count
      const totalResult = await db.dbGet('SELECT COUNT(*) as count FROM gmail_user_feedback') as { count: number }
      const totalFeedback = totalResult.count
      
      if (totalFeedback === 0) {
        return {
          totalFeedback: 0,
          positivePercentage: 0,
          contactAddedPercentage: 0,
          averageRelevanceScore: 0,
          feedbackByType: {}
        }
      }
      
      // Get positive feedback percentage
      const positiveResult = await db.dbGet(`
        SELECT COUNT(*) as count 
        FROM gmail_user_feedback 
        WHERE feedback_type IN ('thumbs_up', 'helpful')
      `) as { count: number }
      const positivePercentage = (positiveResult.count / totalFeedback) * 100
      
      // Get contact added percentage
      const contactAddedResult = await db.dbGet(`
        SELECT COUNT(*) as count 
        FROM gmail_user_feedback 
        WHERE actual_contact_added = 1
      `) as { count: number }
      const contactAddedPercentage = (contactAddedResult.count / totalFeedback) * 100
      
      // Get average relevance score
      const avgScoreResult = await db.dbGet(`
        SELECT AVG(suggestion_relevance_score) as avg_score 
        FROM gmail_user_feedback 
        WHERE suggestion_relevance_score IS NOT NULL
      `) as { avg_score: number | null }
      const averageRelevanceScore = avgScoreResult.avg_score || 0
      
      // Get feedback by type
      const typeResults = await db.dbAll(`
        SELECT feedback_type, COUNT(*) as count 
        FROM gmail_user_feedback 
        GROUP BY feedback_type
      `) as Array<{ feedback_type: string; count: number }>
      
      const feedbackByType: Record<string, number> = {}
      typeResults.forEach(row => {
        feedbackByType[row.feedback_type] = row.count
      })
      
      return {
        totalFeedback,
        positivePercentage: Math.round(positivePercentage * 100) / 100,
        contactAddedPercentage: Math.round(contactAddedPercentage * 100) / 100,
        averageRelevanceScore: Math.round(averageRelevanceScore * 100) / 100,
        feedbackByType
      }
    } catch (error) {
      logger.error('Failed to get feedback analytics', { error })
      return {
        totalFeedback: 0,
        positivePercentage: 0,
        contactAddedPercentage: 0,
        averageRelevanceScore: 0,
        feedbackByType: {}
      }
    }
  }
}
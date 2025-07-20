// @ts-nocheck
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

// Re-export shared ContactSuggestion interface
export type { ContactSuggestion, GmailContactSuggestion, SuggestionFilter, CreateContactSuggestionInput } from '../../types/shared/ContactSuggestion';

export interface ContactDetail {
  name: string
  email: string
  company?: string
  title?: string
  firstContactDate?: Date
  lastContactDate?: Date
  emailSignature?: string
  phoneNumbers?: string[]
  interactionHistory?: ContactInteraction[]
  suggestedFields?: Record<string, any>
  notes?: string
}

export interface ContactInteraction {
  id?: string
  contact_email: string
  interaction_type: 'email_sent' | 'email_received' | 'calendar_event'
  interaction_date: Date
  subject?: string
  gmail_message_id?: string
  calendar_event_id?: string
  metadata?: Record<string, any>
}

export interface FeedbackData {
  suggestion_id: string
  action: 'accept' | 'reject' | 'defer'
  feedback_text?: string
  timestamp: Date
  metadata?: Record<string, any>
}

export interface FeedbackAnalytics {
  totalFeedback: number
  acceptanceRate: number
  rejectionRate: number
  commonReasons: Array<{
    reason: string
    count: number
  }>
}

export interface GmailAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
  scopes: string[]
}

export interface GmailTokens {
  access_token: string
  refresh_token?: string
  scope?: string
  token_type?: string
  expiry_date?: number
}

export interface SuggestionFilter {
  includeRecentOnly?: boolean
  minFrequency?: number
  excludeAutomated?: boolean
  sources?: Array<'gmail' | 'calendar'>
  timeRange?: {
    start: Date
    end: Date
  }
}

export interface ContactEnrichmentOptions {
  includeLLMAnalysis?: boolean
  includeSignatureExtraction?: boolean
  includeInteractionHistory?: boolean
  maxHistoryItems?: number
}

export interface EmailFilterConfig {
  excludePatterns?: string[]
  includePatterns?: string[]
  automatedEmailPatterns?: string[]
  mailingListPatterns?: string[]
}
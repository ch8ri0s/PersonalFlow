// @ts-nocheck
import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailApiService } from './GmailApiService';
import { GmailCalendarService } from './GmailCalendarService';
import LLMContactAnalyzer from '../LLMContactAnalyzer';
import type { ContactDetail, ContactInteraction, ContactEnrichmentOptions } from './types';

/**
 * GmailContactEnrichmentService - Contact detail enrichment and field suggestions
 */
export class GmailContactEnrichmentService {
  private utilityService: GmailUtilityService;
  private apiService: GmailApiService;
  private calendarService: GmailCalendarService;
  private llmAnalyzer: LLMContactAnalyzer | null = null;

  constructor(
    apiService: GmailApiService,
    calendarService: GmailCalendarService
  ) {
    this.utilityService = new GmailUtilityService();
    this.apiService = apiService;
    this.calendarService = calendarService;
  }

  /**
   * Set LLM analyzer for enhanced enrichment
   */
  setLLMAnalyzer(llmAnalyzer: LLMContactAnalyzer): void {
    this.llmAnalyzer = llmAnalyzer;
    logger.info('LLM analyzer configured for contact enrichment');
  }

  /**
   * Get detailed contact information with enrichment
   */
  async getContactDetail(
    email: string,
    options: ContactEnrichmentOptions = {}
  ): Promise<ContactDetail | null> {
    const {
      includeLLMAnalysis = true,
      includeSignatureExtraction = true,
      includeInteractionHistory = true,
      maxHistoryItems = 50
    } = options;

    try {
      const normalizedEmail = this.utilityService.normalizeEmail(email);
      if (!this.utilityService.isValidEmail(normalizedEmail)) {
        logger.warn('Invalid email provided for contact detail', { email });
        return null;
      }

      logger.debug('Getting contact detail', { email: normalizedEmail, options });

      // Get basic contact information
      const basicInfo = await this.getBasicContactInfo(normalizedEmail);
      if (!basicInfo) {
        return null;
      }

      // Build contact detail object
      const contactDetail: ContactDetail = {
        name: basicInfo.name,
        email: normalizedEmail,
        company: basicInfo.company,
        firstContactDate: basicInfo.firstContactDate,
        lastContactDate: basicInfo.lastContactDate
      };

      // Extract email signature if requested
      if (includeSignatureExtraction) {
        const signatureInfo = await this.extractEmailSignature(normalizedEmail);
        if (signatureInfo) {
          contactDetail.emailSignature = signatureInfo.signature;
          contactDetail.title = signatureInfo.title;
          contactDetail.phoneNumbers = signatureInfo.phoneNumbers;
          if (signatureInfo.company && !contactDetail.company) {
            contactDetail.company = signatureInfo.company;
          }
        }
      }

      // Get interaction history if requested
      if (includeInteractionHistory) {
        contactDetail.interactionHistory = await this.getInteractionHistory(
          normalizedEmail,
          maxHistoryItems
        );
      }

      // Perform LLM analysis if available and requested
      if (includeLLMAnalysis && this.llmAnalyzer) {
        const llmEnrichment = await this.performLLMEnrichment(contactDetail);
        if (llmEnrichment) {
          contactDetail.suggestedFields = llmEnrichment.suggestedFields;
          contactDetail.notes = llmEnrichment.notes;
          if (llmEnrichment.title && !contactDetail.title) {
            contactDetail.title = llmEnrichment.title;
          }
        }
      }

      logger.info('Contact detail enrichment completed', {
        email: normalizedEmail,
        hasSignature: !!contactDetail.emailSignature,
        hasTitle: !!contactDetail.title,
        hasCompany: !!contactDetail.company,
        interactionCount: contactDetail.interactionHistory?.length || 0,
        hasSuggestedFields: !!contactDetail.suggestedFields
      });

      return contactDetail;

    } catch (error) {
      logger.error('Failed to get contact detail', { email, error });
      return null;
    }
  }

  /**
   * Get basic contact information from emails and calendar
   */
  private async getBasicContactInfo(email: string): Promise<{
    name: string;
    company?: string;
    firstContactDate?: Date;
    lastContactDate?: Date;
  } | null> {
    try {
      // Search for messages from this contact
      const messages = await this.apiService.searchMessages(`from:${email}`, 20);
      
      // Get calendar events with this attendee
      const events = await this.calendarService.getEventsWithAttendees([email], {
        daysBack: 365,
        maxResults: 10
      });

      if (messages.length === 0 && events.length === 0) {
        return null;
      }

      // Extract names from messages
      const names = new Set<string>();
      const companies = new Set<string>();
      const dates: Date[] = [];

      // Process messages
      for (const message of messages) {
        const name = this.utilityService.extractName(message.from);
        if (name) {
          names.add(name);
        }

        const domain = this.utilityService.extractDomain(message.from);
        const company = this.utilityService.extractCompanyFromDomain(domain);
        if (company) {
          companies.add(company);
        }

        dates.push(message.date);
      }

      // Process calendar events
      for (const event of events) {
        dates.push(event.start);
      }

      // Determine best name
      let bestName = '';
      if (names.size > 0) {
        // Use the most complete name (longest)
        bestName = Array.from(names).sort((a, b) => b.length - a.length)[0];
      } else {
        bestName = this.utilityService.extractName(email);
      }

      // Format name
      bestName = this.utilityService.formatName(bestName);

      // Determine company
      const company = companies.size > 0 ? Array.from(companies)[0] : undefined;

      // Determine date range
      let firstContactDate: Date | undefined;
      let lastContactDate: Date | undefined;
      
      if (dates.length > 0) {
        dates.sort((a, b) => a.getTime() - b.getTime());
        firstContactDate = dates[0];
        lastContactDate = dates[dates.length - 1];
      }

      return {
        name: bestName,
        company,
        firstContactDate,
        lastContactDate
      };

    } catch (error) {
      logger.error('Failed to get basic contact info', { email, error });
      return null;
    }
  }

  /**
   * Extract email signature and parse contact information
   */
  private async extractEmailSignature(email: string): Promise<{
    signature?: string;
    title?: string;
    company?: string;
    phoneNumbers?: string[];
  } | null> {
    try {
      // Get recent messages to find signature
      const messages = await this.apiService.searchMessages(`from:${email}`, 5);
      
      for (const message of messages) {
        // Get full message body
        const messageBody = await this.apiService.getMessageBody(message.id);
        if (!messageBody) {
          continue;
        }

        // Try to extract signature from plain text first
        let signature = this.extractSignatureFromText(messageBody.textPlain || '');
        
        // Fall back to HTML if no plain text signature
        if (!signature && messageBody.textHtml) {
          const plainFromHtml = this.stripHtmlTags(messageBody.textHtml);
          signature = this.extractSignatureFromText(plainFromHtml);
        }

        if (signature) {
          // Parse signature for additional info
          const title = this.utilityService.extractTitleFromSignature(signature);
          const company = this.utilityService.extractCompanyFromSignature(signature);
          const phoneNumbers = this.utilityService.extractPhoneNumbers(signature);

          return {
            signature,
            title,
            company,
            phoneNumbers: phoneNumbers.length > 0 ? phoneNumbers : undefined
          };
        }
      }

      return null;

    } catch (error) {
      logger.warn('Failed to extract email signature', { email, error });
      return null;
    }
  }

  /**
   * Extract signature from email text
   */
  private extractSignatureFromText(text: string): string | null {
    if (!text) return null;

    // Common signature patterns
    const signaturePatterns = [
      /(?:^|\n)--\s*\n(.*?)$/s,  // Standard -- delimiter
      /(?:^|\n)_{2,}\s*\n(.*?)$/s,  // Underscore delimiter
      /(?:^|\n)Sent from my [\w\s]+/i,  // Mobile signatures
      /(?:^|\n)Best regards,?\s*\n(.*?)$/s,  // Best regards
      /(?:^|\n)Sincerely,?\s*\n(.*?)$/s,   // Sincerely
      /(?:^|\n)Kind regards,?\s*\n(.*?)$/s, // Kind regards
      /(?:^|\n)Thanks,?\s*\n(.*?)$/s       // Thanks
    ];

    for (const pattern of signaturePatterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const signature = match[1].trim();
        
        // Filter out very short or very long signatures
        if (signature.length > 10 && signature.length < 500) {
          return signature;
        }
      }
    }

    // Look for signature in last few lines if no delimiter found
    const lines = text.split('\n');
    if (lines.length > 3) {
      const lastLines = lines.slice(-5).join('\n').trim();
      
      // Check if it looks like a signature (contains contact info patterns)
      if (this.looksLikeSignature(lastLines)) {
        return lastLines;
      }
    }

    return null;
  }

  /**
   * Check if text looks like an email signature
   */
  private looksLikeSignature(text: string): boolean {
    const signatureIndicators = [
      /@\w+\.\w+/,  // Email address
      /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/,  // Phone number
      /\b(?:CEO|CTO|Director|Manager|VP|President)\b/i,  // Job titles
      /\b(?:Inc|LLC|Corp|Ltd|Company)\b/i,  // Company indicators
      /\b(?:www\.|https?:\/\/)/i  // Website URLs
    ];

    let indicatorCount = 0;
    for (const pattern of signatureIndicators) {
      if (pattern.test(text)) {
        indicatorCount++;
      }
    }

    // Consider it a signature if it has 2+ indicators and is reasonably short
    return indicatorCount >= 2 && text.length < 300;
  }

  /**
   * Strip HTML tags from text
   */
  private stripHtmlTags(html: string): string {
    return html
      .replace(/<[^>]*>/g, ' ')  // Remove HTML tags
      .replace(/&nbsp;/gi, ' ')  // Replace &nbsp;
      .replace(/&[a-z]+;/gi, ' ')  // Replace other entities
      .replace(/\s+/g, ' ')  // Normalize whitespace
      .trim();
  }

  /**
   * Get interaction history for contact
   */
  private async getInteractionHistory(
    email: string,
    maxItems: number
  ): Promise<ContactInteraction[]> {
    const interactions: ContactInteraction[] = [];

    try {
      // Get email interactions
      const messages = await this.apiService.searchMessages(
        `from:${email} OR to:${email}`,
        Math.min(maxItems, 30)
      );

      for (const message of messages) {
        const isReceived = this.utilityService.normalizeEmail(message.from) === email;
        
        interactions.push({
          contact_email: email,
          interaction_type: isReceived ? 'email_received' : 'email_sent',
          interaction_date: message.date,
          subject: message.subject,
          gmail_message_id: message.id
        });
      }

      // Get calendar interactions
      const events = await this.calendarService.getEventsWithAttendees([email], {
        daysBack: 365,
        maxResults: Math.min(maxItems, 20)
      });

      for (const event of events) {
        interactions.push({
          contact_email: email,
          interaction_type: 'calendar_event',
          interaction_date: event.start,
          subject: event.summary,
          calendar_event_id: event.id
        });
      }

      // Sort by date (most recent first) and limit
      return interactions
        .sort((a, b) => b.interaction_date.getTime() - a.interaction_date.getTime())
        .slice(0, maxItems);

    } catch (error) {
      logger.error('Failed to get interaction history', { email, error });
      return [];
    }
  }

  /**
   * Perform LLM-based enrichment
   */
  private async performLLMEnrichment(contactDetail: ContactDetail): Promise<{
    suggestedFields?: Record<string, any>;
    notes?: string;
    title?: string;
  } | null> {
    if (!this.llmAnalyzer) {
      return null;
    }

    try {
      // Prepare context for LLM analysis
      const recentInteractions = contactDetail.interactionHistory?.slice(0, 10) || [];
      
      const emailContext = recentInteractions
        .filter(i => i.interaction_type.includes('email'))
        .map(i => ({
          subject: i.subject || '',
          snippet: '', // Would need to fetch message content
          date: i.interaction_date,
          from: i.interaction_type === 'email_received' ? contactDetail.email : '',
          to: i.interaction_type === 'email_sent' ? contactDetail.email : ''
        }));

      const calendarContext = recentInteractions
        .filter(i => i.interaction_type === 'calendar_event')
        .map(i => ({
          summary: i.subject || '',
          start: i.interaction_date,
          end: new Date(i.interaction_date.getTime() + 60 * 60 * 1000), // Assume 1 hour
          attendees: [contactDetail.email]
        }));

      // Perform LLM analysis
      const analysis = await this.llmAnalyzer.suggestContactFields({
        email: contactDetail.email,
        name: contactDetail.name,
        company: contactDetail.company,
        title: contactDetail.title,
        phoneNumbers: contactDetail.phoneNumbers,
        emailSignature: contactDetail.emailSignature
      }, emailContext, calendarContext);

      return {
        suggestedFields: analysis.suggestedFields,
        notes: analysis.notes,
        title: analysis.title
      };

    } catch (error) {
      logger.warn('LLM enrichment failed', {
        email: contactDetail.email,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  /**
   * Get contact suggestions for similar contacts
   */
  async getSimilarContacts(email: string, maxSuggestions: number = 5): Promise<string[]> {
    try {
      const contactDetail = await this.getContactDetail(email, {
        includeLLMAnalysis: false,
        includeSignatureExtraction: false,
        includeInteractionHistory: true,
        maxHistoryItems: 20
      });

      if (!contactDetail || !contactDetail.company) {
        return [];
      }

      // Find contacts from the same company
      const domain = this.utilityService.extractDomain(email);
      const companyMessages = await this.apiService.searchMessages(
        `from:@${domain}`,
        maxSuggestions * 2
      );

      const similarEmails = new Set<string>();
      for (const message of companyMessages) {
        const fromEmail = this.utilityService.normalizeEmail(message.from);
        if (fromEmail !== email && this.utilityService.isValidEmail(fromEmail)) {
          similarEmails.add(fromEmail);
        }
        
        if (similarEmails.size >= maxSuggestions) {
          break;
        }
      }

      return Array.from(similarEmails);

    } catch (error) {
      logger.error('Failed to get similar contacts', { email, error });
      return [];
    }
  }

  /**
   * Get enrichment statistics
   */
  async getEnrichmentStats(emails: string[]): Promise<{
    total: number;
    withSignatures: number;
    withTitles: number;
    withCompanies: number;
    withPhoneNumbers: number;
    averageInteractions: number;
  }> {
    const stats = {
      total: emails.length,
      withSignatures: 0,
      withTitles: 0,
      withCompanies: 0,
      withPhoneNumbers: 0,
      averageInteractions: 0
    };

    let totalInteractions = 0;

    for (const email of emails.slice(0, 10)) { // Limit for performance
      try {
        const detail = await this.getContactDetail(email, {
          includeLLMAnalysis: false,
          includeSignatureExtraction: true,
          includeInteractionHistory: true,
          maxHistoryItems: 50
        });

        if (detail) {
          if (detail.emailSignature) stats.withSignatures++;
          if (detail.title) stats.withTitles++;
          if (detail.company) stats.withCompanies++;
          if (detail.phoneNumbers && detail.phoneNumbers.length > 0) stats.withPhoneNumbers++;
          
          totalInteractions += detail.interactionHistory?.length || 0;
        }
      } catch (error) {
        logger.warn('Failed to get enrichment stats for email', { email, error });
      }
    }

    stats.averageInteractions = stats.total > 0 ? totalInteractions / stats.total : 0;

    return stats;
  }
}
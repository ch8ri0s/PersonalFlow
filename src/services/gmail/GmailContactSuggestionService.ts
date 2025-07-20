// @ts-nocheck
import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailFilteringService } from './GmailFilteringService';
import { GmailApiService } from './GmailApiService';
import { GmailCalendarService } from './GmailCalendarService';
import LLMContactAnalyzer, { 
  EnhancedContactData, 
  EmailContext, 
  CalendarEventContext,
  ContactRelevanceAnalysis
} from '../LLMContactAnalyzer';
import type { ContactSuggestion, SuggestionFilter, GmailMessage, CalendarEvent } from './types';

/**
 * GmailContactSuggestionService - Main contact suggestion algorithm with LLM integration
 */
export class GmailContactSuggestionService {
  private utilityService: GmailUtilityService;
  private filteringService: GmailFilteringService;
  private apiService: GmailApiService;
  private calendarService: GmailCalendarService;
  private llmAnalyzer: LLMContactAnalyzer | null = null;

  constructor(
    apiService: GmailApiService,
    calendarService: GmailCalendarService
  ) {
    this.utilityService = new GmailUtilityService();
    this.filteringService = new GmailFilteringService();
    this.apiService = apiService;
    this.calendarService = calendarService;
  }

  /**
   * Set LLM analyzer for enhanced suggestions
   */
  setLLMAnalyzer(llmAnalyzer: LLMContactAnalyzer): void {
    this.llmAnalyzer = llmAnalyzer;
    logger.info('LLM analyzer configured for contact suggestions');
  }

  /**
   * Get contact suggestions with enhanced LLM analysis
   */
  async getContactSuggestions(filter: SuggestionFilter = {}): Promise<ContactSuggestion[]> {
    const startTime = Date.now();
    
    try {
      logger.info('Starting contact suggestion generation', { filter });

      // Set defaults
      const {
        includeRecentOnly = true,
        minFrequency = 1,
        excludeAutomated = true,
        sources = ['gmail', 'calendar'],
        timeRange
      } = filter;

      const suggestions: ContactSuggestion[] = [];

      // Get Gmail suggestions if enabled
      if (sources.includes('gmail')) {
        const gmailSuggestions = await this.getGmailContactSuggestions({
          includeRecentOnly,
          minFrequency,
          excludeAutomated,
          timeRange
        });
        suggestions.push(...gmailSuggestions);
      }

      // Get Calendar suggestions if enabled
      if (sources.includes('calendar')) {
        const calendarSuggestions = await this.getCalendarContactSuggestions({
          includeRecentOnly,
          minFrequency,
          timeRange
        });
        suggestions.push(...calendarSuggestions);
      }

      // Deduplicate and merge suggestions
      const mergedSuggestions = this.mergeAndDeduplicateContacts(suggestions);

      // Enhanced LLM analysis if available
      let enhancedSuggestions: ContactSuggestion[];
      if (this.llmAnalyzer) {
        enhancedSuggestions = await this.performLLMAnalysis(mergedSuggestions);
      } else {
        enhancedSuggestions = this.performFallbackScoring(mergedSuggestions);
      }

      // Sort by relevance score (highest first)
      const sortedSuggestions = enhancedSuggestions.sort((a, b) => 
        (b.relevanceScore || 0) - (a.relevanceScore || 0)
      );

      const duration = Date.now() - startTime;
      logger.info('Contact suggestion generation completed', {
        totalSuggestions: sortedSuggestions.length,
        gmailSources: suggestions.filter(s => s.source === 'gmail').length,
        calendarSources: suggestions.filter(s => s.source === 'calendar').length,
        durationMs: duration,
        usedLLM: !!this.llmAnalyzer
      });

      return sortedSuggestions;

    } catch (error) {
      logger.error('Failed to get contact suggestions', { error, filter });
      throw new Error('Failed to generate contact suggestions');
    }
  }

  /**
   * Get Gmail-based contact suggestions
   */
  private async getGmailContactSuggestions(options: {
    includeRecentOnly: boolean;
    minFrequency: number;
    excludeAutomated: boolean;
    timeRange?: { start: Date; end: Date };
  }): Promise<ContactSuggestion[]> {
    try {
      const daysBack = options.includeRecentOnly ? 30 : 365;
      const messages = await this.apiService.getRecentMessages({
        maxResults: 500,
        daysBack,
        includeHeaders: true
      });

      logger.debug('Processing Gmail messages for suggestions', {
        messageCount: messages.length
      });

      // Analyze email patterns and frequency
      const contactData = this.analyzeEmailPatterns(messages, options);

      // Convert to suggestions
      const suggestions: ContactSuggestion[] = [];
      for (const [email, data] of contactData.entries()) {
        if (data.frequency >= options.minFrequency) {
          const suggestion = this.createContactSuggestion(email, data, 'gmail');
          suggestions.push(suggestion);
        }
      }

      return suggestions;

    } catch (error) {
      logger.error('Failed to get Gmail contact suggestions', { error });
      return [];
    }
  }

  /**
   * Get Calendar-based contact suggestions
   */
  private async getCalendarContactSuggestions(options: {
    includeRecentOnly: boolean;
    minFrequency: number;
    timeRange?: { start: Date; end: Date };
  }): Promise<ContactSuggestion[]> {
    try {
      const daysBack = options.includeRecentOnly ? 30 : 365;
      const events = await this.calendarService.getRecentCalendarEvents({
        maxResults: 200,
        daysBack
      });

      logger.debug('Processing calendar events for suggestions', {
        eventCount: events.length
      });

      // Analyze meeting patterns
      const contactData = this.analyzeCalendarPatterns(events, options);

      // Convert to suggestions
      const suggestions: ContactSuggestion[] = [];
      for (const [email, data] of contactData.entries()) {
        if (data.frequency >= options.minFrequency) {
          const suggestion = this.createContactSuggestion(email, data, 'calendar');
          suggestions.push(suggestion);
        }
      }

      return suggestions;

    } catch (error) {
      logger.error('Failed to get calendar contact suggestions', { error });
      return [];
    }
  }

  /**
   * Analyze email patterns for contact data
   */
  private analyzeEmailPatterns(
    messages: GmailMessage[], 
    options: { excludeAutomated: boolean; timeRange?: { start: Date; end: Date } }
  ): Map<string, any> {
    const contactData = new Map<string, any>();

    for (const message of messages) {
      // Filter by time range if specified
      if (options.timeRange) {
        if (message.date < options.timeRange.start || message.date > options.timeRange.end) {
          continue;
        }
      }

      // Skip automated emails if requested
      if (options.excludeAutomated) {
        const isAutomated = this.filteringService.isAutomatedEmail(
          message.from,
          message.subject,
          message.snippet
        );
        if (isAutomated) {
          continue;
        }
      }

      const email = this.utilityService.normalizeEmail(message.from);
      if (!this.utilityService.isValidEmail(email)) {
        continue;
      }

      // Initialize or update contact data
      if (!contactData.has(email)) {
        contactData.set(email, {
          email,
          frequency: 0,
          firstContact: message.date,
          lastContact: message.date,
          messages: [],
          names: new Set<string>(),
          subjects: [],
          companies: new Set<string>()
        });
      }

      const data = contactData.get(email);
      data.frequency++;
      data.messages.push(message);
      
      // Track latest contact
      if (message.date > data.lastContact) {
        data.lastContact = message.date;
      }
      
      // Track earliest contact
      if (message.date < data.firstContact) {
        data.firstContact = message.date;
      }

      // Extract name variations
      const name = this.utilityService.extractName(message.from);
      if (name) {
        data.names.add(name);
      }

      // Track subjects for context
      if (message.subject) {
        data.subjects.push(message.subject);
      }

      // Extract company from domain
      const domain = this.utilityService.extractDomain(email);
      const company = this.utilityService.extractCompanyFromDomain(domain);
      if (company) {
        data.companies.add(company);
      }
    }

    return contactData;
  }

  /**
   * Analyze calendar patterns for contact data
   */
  private analyzeCalendarPatterns(
    events: CalendarEvent[],
    options: { timeRange?: { start: Date; end: Date } }
  ): Map<string, any> {
    const contactData = new Map<string, any>();

    for (const event of events) {
      // Filter by time range if specified
      if (options.timeRange) {
        if (event.start < options.timeRange.start || event.start > options.timeRange.end) {
          continue;
        }
      }

      for (const attendeeEmail of event.attendees) {
        const email = this.utilityService.normalizeEmail(attendeeEmail);
        if (!this.utilityService.isValidEmail(email)) {
          continue;
        }

        // Initialize or update contact data
        if (!contactData.has(email)) {
          contactData.set(email, {
            email,
            frequency: 0,
            firstContact: event.start,
            lastContact: event.start,
            events: [],
            meetingTypes: new Set<string>(),
            companies: new Set<string>()
          });
        }

        const data = contactData.get(email);
        data.frequency++;
        data.events.push(event);

        // Track latest contact
        if (event.start > data.lastContact) {
          data.lastContact = event.start;
        }

        // Track earliest contact
        if (event.start < data.firstContact) {
          data.firstContact = event.start;
        }

        // Categorize meeting type
        const meetingType = this.categorizeMeeting(event.summary);
        data.meetingTypes.add(meetingType);

        // Extract company from domain
        const domain = this.utilityService.extractDomain(email);
        const company = this.utilityService.extractCompanyFromDomain(domain);
        if (company) {
          data.companies.add(company);
        }
      }
    }

    return contactData;
  }

  /**
   * Create contact suggestion from analyzed data
   */
  private createContactSuggestion(
    email: string,
    data: any,
    source: 'gmail' | 'calendar'
  ): ContactSuggestion {
    // Determine best name
    let name = '';
    if (data.names && data.names.size > 0) {
      // Use the most common name or the longest one
      name = Array.from(data.names).sort((a, b) => b.length - a.length)[0];
    } else {
      name = this.utilityService.extractNameFromEmail ? 
        this.utilityService.extractNameFromEmail(email) :
        this.utilityService.extractName(email);
    }

    // Format name properly
    name = this.utilityService.formatName(name);

    // Determine company
    let company: string | undefined;
    if (data.companies && data.companies.size > 0) {
      company = Array.from(data.companies)[0];
    }

    // Generate suggested first/last names
    const nameParts = name.split(' ');
    const suggestedFirstName = nameParts[0] || '';
    const suggestedLastName = nameParts.slice(1).join(' ') || '';

    return {
      id: this.utilityService.generateContactId(email, source),
      name,
      email,
      frequency: data.frequency,
      lastContact: data.lastContact,
      source,
      additionalData: {
        company,
        suggestedFirstName,
        suggestedLastName
      }
    };
  }

  /**
   * Merge and deduplicate contact suggestions
   */
  private mergeAndDeduplicateContacts(suggestions: ContactSuggestion[]): ContactSuggestion[] {
    const emailMap = new Map<string, ContactSuggestion>();

    for (const suggestion of suggestions) {
      const email = this.utilityService.normalizeEmail(suggestion.email);
      
      if (emailMap.has(email)) {
        // Merge with existing suggestion
        const existing = emailMap.get(email)!;
        
        // Combine frequency
        existing.frequency += suggestion.frequency;
        
        // Use latest contact date
        if (suggestion.lastContact > existing.lastContact) {
          existing.lastContact = suggestion.lastContact;
        }

        // Merge additional data
        if (suggestion.additionalData.company && !existing.additionalData.company) {
          existing.additionalData.company = suggestion.additionalData.company;
        }

        // Prefer Gmail source over calendar for primary data
        if (suggestion.source === 'gmail' && existing.source === 'calendar') {
          existing.name = suggestion.name;
          existing.additionalData = { ...existing.additionalData, ...suggestion.additionalData };
          existing.source = 'gmail';
        }
      } else {
        emailMap.set(email, { ...suggestion });
      }
    }

    return Array.from(emailMap.values());
  }

  /**
   * Perform LLM analysis for enhanced suggestions
   */
  private async performLLMAnalysis(suggestions: ContactSuggestion[]): Promise<ContactSuggestion[]> {
    if (!this.llmAnalyzer) {
      return suggestions;
    }

    const enhancedSuggestions: ContactSuggestion[] = [];

    for (const suggestion of suggestions) {
      try {
        // Prepare context for LLM analysis
        const emailContext: EmailContext[] = [];
        const calendarContext: CalendarEventContext[] = [];

        // Get recent messages for this contact
        const recentMessages = await this.apiService.searchMessages(
          `from:${suggestion.email}`,
          10
        );

        for (const message of recentMessages) {
          emailContext.push({
            subject: message.subject,
            snippet: message.snippet,
            date: message.date,
            from: message.from,
            to: message.to
          });
        }

        // Get recent calendar events
        const recentEvents = await this.calendarService.getEventsWithAttendees(
          [suggestion.email],
          { daysBack: 30, maxResults: 5 }
        );

        for (const event of recentEvents) {
          calendarContext.push({
            summary: event.summary,
            start: event.start,
            end: event.end,
            attendees: event.attendees
          });
        }

        // Perform LLM analysis
        const analysis = await this.llmAnalyzer.analyzeContactRelevance({
          email: suggestion.email,
          name: suggestion.name,
          frequency: suggestion.frequency,
          lastContactDate: suggestion.lastContact,
          company: suggestion.additionalData.company
        }, emailContext, calendarContext);

        // Enhanced suggestion with LLM data
        const enhancedSuggestion: ContactSuggestion = {
          ...suggestion,
          relevanceScore: analysis.relevanceScore,
          relationshipType: analysis.relationshipType,
          suggestedAction: analysis.suggestedAction,
          analysisMetadata: {
            confidence: analysis.confidence,
            reasoning: analysis.reasoning,
            suggestedFields: analysis.suggestedFields || {}
          }
        };

        enhancedSuggestions.push(enhancedSuggestion);

      } catch (error) {
        logger.warn('LLM analysis failed for contact', {
          email: suggestion.email,
          error: error instanceof Error ? error.message : String(error)
        });
        
        // Fall back to basic scoring
        const fallbackSuggestion = this.performFallbackScoring([suggestion])[0];
        enhancedSuggestions.push(fallbackSuggestion);
      }
    }

    return enhancedSuggestions;
  }

  /**
   * Fallback scoring when LLM is not available
   */
  private performFallbackScoring(suggestions: ContactSuggestion[]): ContactSuggestion[] {
    const scoredSuggestions = suggestions.map(suggestion => {
      let score = 0;

      // Frequency scoring (0-40 points)
      score += Math.min(suggestion.frequency * 2, 40);

      // Recency scoring (0-30 points)
      const daysSinceLastContact = (Date.now() - suggestion.lastContact.getTime()) / (1000 * 60 * 60 * 24);
      if (daysSinceLastContact <= 7) {
        score += 30;
      } else if (daysSinceLastContact <= 30) {
        score += 20;
      } else if (daysSinceLastContact <= 90) {
        score += 10;
      }

      // Company presence (0-20 points)
      if (suggestion.additionalData.company) {
        score += 20;
      }

      // Source bonus (0-10 points)
      if (suggestion.source === 'gmail') {
        score += 10; // Gmail interactions often more personal
      } else {
        score += 5;  // Calendar meetings are also valuable
      }

      return {
        ...suggestion,
        relevanceScore: Math.min(score, 100),
        relationshipType: this.inferRelationshipType(suggestion),
        suggestedAction: this.inferSuggestedAction(suggestion)
      };
    });

    return scoredSuggestions;
  }

  /**
   * Infer relationship type from suggestion data
   */
  private inferRelationshipType(suggestion: ContactSuggestion): string {
    const domain = this.utilityService.extractDomain(suggestion.email);
    
    if (suggestion.frequency >= 10) {
      return 'frequent_contact';
    } else if (suggestion.additionalData.company) {
      return 'business_contact';
    } else if (domain.includes('gmail') || domain.includes('yahoo') || domain.includes('hotmail')) {
      return 'personal_contact';
    } else {
      return 'professional_contact';
    }
  }

  /**
   * Infer suggested action based on contact data
   */
  private inferSuggestedAction(suggestion: ContactSuggestion): string {
    const daysSinceLastContact = (Date.now() - suggestion.lastContact.getTime()) / (1000 * 60 * 60 * 24);
    
    if (daysSinceLastContact > 90) {
      return 'reconnect';
    } else if (daysSinceLastContact > 30) {
      return 'follow_up';
    } else if (suggestion.frequency >= 5) {
      return 'maintain_relationship';
    } else {
      return 'add_to_contacts';
    }
  }

  /**
   * Categorize meeting type from summary
   */
  private categorizeMeeting(summary: string): string {
    const lowerSummary = summary.toLowerCase();
    
    if (lowerSummary.includes('interview') || lowerSummary.includes('screening')) {
      return 'interview';
    } else if (lowerSummary.includes('standup') || lowerSummary.includes('daily')) {
      return 'standup';
    } else if (lowerSummary.includes('one-on-one') || lowerSummary.includes('1:1')) {
      return 'one_on_one';
    } else if (lowerSummary.includes('review') || lowerSummary.includes('retrospective')) {
      return 'review';
    } else if (lowerSummary.includes('demo') || lowerSummary.includes('presentation')) {
      return 'demo';
    } else {
      return 'general_meeting';
    }
  }

  /**
   * Get suggestion statistics
   */
  getSuggestionStats(suggestions: ContactSuggestion[]): {
    total: number;
    bySource: Record<string, number>;
    byRelationshipType: Record<string, number>;
    averageScore: number;
    highScoreCount: number;
  } {
    const stats = {
      total: suggestions.length,
      bySource: {} as Record<string, number>,
      byRelationshipType: {} as Record<string, number>,
      averageScore: 0,
      highScoreCount: 0
    };

    let totalScore = 0;

    for (const suggestion of suggestions) {
      // Count by source
      stats.bySource[suggestion.source] = (stats.bySource[suggestion.source] || 0) + 1;
      
      // Count by relationship type
      if (suggestion.relationshipType) {
        stats.byRelationshipType[suggestion.relationshipType] = 
          (stats.byRelationshipType[suggestion.relationshipType] || 0) + 1;
      }

      // Score statistics
      if (suggestion.relevanceScore) {
        totalScore += suggestion.relevanceScore;
        if (suggestion.relevanceScore >= 70) {
          stats.highScoreCount++;
        }
      }
    }

    stats.averageScore = suggestions.length > 0 ? totalScore / suggestions.length : 0;

    return stats;
  }
}
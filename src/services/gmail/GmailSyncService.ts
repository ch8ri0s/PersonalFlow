// @ts-nocheck
import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailApiService } from './GmailApiService';
import { GmailCalendarService } from './GmailCalendarService';
import { ContactEmailMatcher } from '../ContactEmailMatcher';
import type { ContactInteraction } from './types';

/**
 * GmailSyncService - Contact interaction synchronization and integration
 */
export class GmailSyncService {
  private utilityService: GmailUtilityService;
  private apiService: GmailApiService;
  private calendarService: GmailCalendarService;
  private emailMatcher: ContactEmailMatcher | null = null;

  constructor(
    apiService: GmailApiService,
    calendarService: GmailCalendarService
  ) {
    this.utilityService = new GmailUtilityService();
    this.apiService = apiService;
    this.calendarService = calendarService;
  }

  /**
   * Set email matcher for contact integration
   */
  setEmailMatcher(emailMatcher: ContactEmailMatcher): void {
    this.emailMatcher = emailMatcher;
    logger.info('Email matcher configured for Gmail sync');
  }

  /**
   * Sync contact interactions from Gmail and Calendar
   */
  async syncContactInteractions(options: {
    daysBack?: number;
    maxMessages?: number;
    maxEvents?: number;
    contactEmails?: string[];
  } = {}): Promise<{
    emailInteractions: number;
    calendarInteractions: number;
    matchedContacts: number;
    errors: string[];
  }> {
    const {
      daysBack = 30,
      maxMessages = 100,
      maxEvents = 50,
      contactEmails
    } = options;

    const startTime = Date.now();
    const results = {
      emailInteractions: 0,
      calendarInteractions: 0,
      matchedContacts: 0,
      errors: [] as string[]
    };

    try {
      logger.info('Starting contact interaction sync', { options });

      // Sync email interactions
      const emailResults = await this.syncEmailInteractions({
        daysBack,
        maxMessages,
        contactEmails
      });
      results.emailInteractions = emailResults.interactions;
      results.errors.push(...emailResults.errors);

      // Sync calendar interactions
      const calendarResults = await this.syncCalendarInteractions({
        daysBack,
        maxEvents,
        contactEmails
      });
      results.calendarInteractions = calendarResults.interactions;
      results.errors.push(...calendarResults.errors);

      // Match interactions with existing contacts if email matcher is available
      if (this.emailMatcher) {
        const matchResults = await this.matchInteractionsWithContacts();
        results.matchedContacts = matchResults.matched;
        results.errors.push(...matchResults.errors);
      }

      const duration = Date.now() - startTime;
      logger.info('Contact interaction sync completed', {
        ...results,
        durationMs: duration
      });

      return results;

    } catch (error) {
      logger.error('Failed to sync contact interactions', { error, options });
      results.errors.push(error instanceof Error ? error.message : 'Unknown sync error');
      return results;
    }
  }

  /**
   * Sync email interactions
   */
  private async syncEmailInteractions(options: {
    daysBack: number;
    maxMessages: number;
    contactEmails?: string[];
  }): Promise<{
    interactions: number;
    errors: string[];
  }> {
    const errors: string[] = [];
    let interactions = 0;

    try {
      // Build search query
      let searchQuery = '';
      if (options.contactEmails && options.contactEmails.length > 0) {
        const emailQueries = options.contactEmails.map(email => `from:${email} OR to:${email}`);
        searchQuery = `(${emailQueries.join(' OR ')})`;
      }

      // Get recent messages
      const messages = await this.apiService.getRecentMessages({
        maxResults: options.maxMessages,
        daysBack: options.daysBack,
        query: searchQuery,
        includeHeaders: true
      });

      logger.debug('Processing email messages for sync', {
        messageCount: messages.length
      });

      // Process each message
      for (const message of messages) {
        try {
          // Create interaction records for both sender and recipients
          const fromEmail = this.utilityService.normalizeEmail(message.from);
          const toEmail = this.utilityService.normalizeEmail(message.to);

          // Record interaction with sender (if we received the email)
          if (this.utilityService.isValidEmail(fromEmail)) {
            await this.recordEmailInteraction({
              contact_email: fromEmail,
              interaction_type: 'email_received',
              interaction_date: message.date,
              subject: message.subject,
              gmail_message_id: message.id
            });
            interactions++;
          }

          // Record interaction with recipient (if we sent the email)
          if (this.utilityService.isValidEmail(toEmail) && fromEmail !== toEmail) {
            await this.recordEmailInteraction({
              contact_email: toEmail,
              interaction_type: 'email_sent',
              interaction_date: message.date,
              subject: message.subject,
              gmail_message_id: message.id
            });
            interactions++;
          }

        } catch (error) {
          const errorMsg = `Failed to process message ${message.id}: ${error instanceof Error ? error.message : String(error)}`;
          errors.push(errorMsg);
          logger.warn('Failed to process email message', {
            messageId: message.id,
            error
          });
        }
      }

    } catch (error) {
      const errorMsg = `Failed to sync email interactions: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(errorMsg);
      logger.error('Failed to sync email interactions', { error });
    }

    return { interactions, errors };
  }

  /**
   * Sync calendar interactions
   */
  private async syncCalendarInteractions(options: {
    daysBack: number;
    maxEvents: number;
    contactEmails?: string[];
  }): Promise<{
    interactions: number;
    errors: string[];
  }> {
    const errors: string[] = [];
    let interactions = 0;

    try {
      // Get recent calendar events
      const events = await this.calendarService.getRecentCalendarEvents({
        maxResults: options.maxEvents,
        daysBack: options.daysBack
      });

      logger.debug('Processing calendar events for sync', {
        eventCount: events.length
      });

      // Process each event
      for (const event of events) {
        try {
          // Filter attendees if specific emails provided
          let attendeesToProcess = event.attendees;
          if (options.contactEmails && options.contactEmails.length > 0) {
            attendeesToProcess = event.attendees.filter(attendee =>
              options.contactEmails!.some(email =>
                this.utilityService.normalizeEmail(email) === this.utilityService.normalizeEmail(attendee)
              )
            );
          }

          // Record interaction for each attendee
          for (const attendee of attendeesToProcess) {
            const email = this.utilityService.normalizeEmail(attendee);
            if (this.utilityService.isValidEmail(email)) {
              await this.recordCalendarInteraction({
                contact_email: email,
                interaction_type: 'calendar_event',
                interaction_date: event.start,
                subject: event.summary,
                calendar_event_id: event.id
              });
              interactions++;
            }
          }

        } catch (error) {
          const errorMsg = `Failed to process event ${event.id}: ${error instanceof Error ? error.message : String(error)}`;
          errors.push(errorMsg);
          logger.warn('Failed to process calendar event', {
            eventId: event.id,
            error
          });
        }
      }

    } catch (error) {
      const errorMsg = `Failed to sync calendar interactions: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(errorMsg);
      logger.error('Failed to sync calendar interactions', { error });
    }

    return { interactions, errors };
  }

  /**
   * Record email interaction
   */
  private async recordEmailInteraction(interaction: ContactInteraction): Promise<void> {
    // This would typically store to a database
    // For now, we'll log the interaction
    logger.debug('Recording email interaction', {
      email: this.utilityService.sanitizeForLog(interaction.contact_email),
      type: interaction.interaction_type,
      date: interaction.interaction_date.toISOString(),
      subject: this.utilityService.sanitizeForLog(interaction.subject || '')
    });

    // If email matcher is available, try to match with existing contacts
    if (this.emailMatcher) {
      try {
        const matchResult = await this.emailMatcher.findContactByEmail(interaction.contact_email);
        if (matchResult.success && matchResult.contact) {
          logger.debug('Matched email interaction with existing contact', {
            email: this.utilityService.sanitizeForLog(interaction.contact_email),
            contactId: matchResult.contact.id
          });
        }
      } catch (error) {
        logger.warn('Failed to match email with existing contact', {
          email: this.utilityService.sanitizeForLog(interaction.contact_email),
          error
        });
      }
    }
  }

  /**
   * Record calendar interaction
   */
  private async recordCalendarInteraction(interaction: ContactInteraction): Promise<void> {
    // This would typically store to a database
    // For now, we'll log the interaction
    logger.debug('Recording calendar interaction', {
      email: this.utilityService.sanitizeForLog(interaction.contact_email),
      type: interaction.interaction_type,
      date: interaction.interaction_date.toISOString(),
      subject: this.utilityService.sanitizeForLog(interaction.subject || '')
    });

    // If email matcher is available, try to match with existing contacts
    if (this.emailMatcher) {
      try {
        const matchResult = await this.emailMatcher.findContactByEmail(interaction.contact_email);
        if (matchResult.success && matchResult.contact) {
          logger.debug('Matched calendar interaction with existing contact', {
            email: this.utilityService.sanitizeForLog(interaction.contact_email),
            contactId: matchResult.contact.id
          });
        }
      } catch (error) {
        logger.warn('Failed to match calendar attendee with existing contact', {
          email: this.utilityService.sanitizeForLog(interaction.contact_email),
          error
        });
      }
    }
  }

  /**
   * Match recorded interactions with existing contacts
   */
  private async matchInteractionsWithContacts(): Promise<{
    matched: number;
    errors: string[];
  }> {
    const errors: string[] = [];
    let matched = 0;

    if (!this.emailMatcher) {
      return { matched, errors };
    }

    try {
      logger.debug('Matching interactions with existing contacts');
      
      // This would typically query stored interactions and match them
      // For now, we'll return success
      logger.info('Interaction matching completed', { matched });

    } catch (error) {
      const errorMsg = `Failed to match interactions: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(errorMsg);
      logger.error('Failed to match interactions with contacts', { error });
    }

    return { matched, errors };
  }

  /**
   * Get sync statistics
   */
  async getSyncStats(daysBack: number = 30): Promise<{
    totalEmails: number;
    totalEvents: number;
    uniqueContacts: number;
    lastSyncDate?: Date;
    syncFrequency: {
      emails: number;
      events: number;
    };
  }> {
    try {
      // Get recent messages
      const messages = await this.apiService.getRecentMessages({
        maxResults: 200,
        daysBack
      });

      // Get recent events
      const events = await this.calendarService.getRecentCalendarEvents({
        maxResults: 100,
        daysBack
      });

      // Extract unique contacts
      const uniqueEmails = new Set<string>();
      
      for (const message of messages) {
        const fromEmail = this.utilityService.normalizeEmail(message.from);
        const toEmail = this.utilityService.normalizeEmail(message.to);
        
        if (this.utilityService.isValidEmail(fromEmail)) {
          uniqueEmails.add(fromEmail);
        }
        if (this.utilityService.isValidEmail(toEmail)) {
          uniqueEmails.add(toEmail);
        }
      }

      for (const event of events) {
        for (const attendee of event.attendees) {
          const email = this.utilityService.normalizeEmail(attendee);
          if (this.utilityService.isValidEmail(email)) {
            uniqueEmails.add(email);
          }
        }
      }

      // Calculate sync frequency (per day)
      const syncFrequency = {
        emails: messages.length / daysBack,
        events: events.length / daysBack
      };

      return {
        totalEmails: messages.length,
        totalEvents: events.length,
        uniqueContacts: uniqueEmails.size,
        lastSyncDate: new Date(), // Would be stored/retrieved from sync metadata
        syncFrequency
      };

    } catch (error) {
      logger.error('Failed to get sync stats', { error });
      return {
        totalEmails: 0,
        totalEvents: 0,
        uniqueContacts: 0,
        syncFrequency: { emails: 0, events: 0 }
      };
    }
  }

  /**
   * Sync specific contact's interactions
   */
  async syncContactSpecificInteractions(email: string, daysBack: number = 90): Promise<{
    emailInteractions: ContactInteraction[];
    calendarInteractions: ContactInteraction[];
    totalInteractions: number;
  }> {
    const normalizedEmail = this.utilityService.normalizeEmail(email);
    const emailInteractions: ContactInteraction[] = [];
    const calendarInteractions: ContactInteraction[] = [];

    try {
      // Get email interactions
      const messages = await this.apiService.searchMessages(
        `from:${normalizedEmail} OR to:${normalizedEmail}`,
        50
      );

      for (const message of messages) {
        const isReceived = this.utilityService.normalizeEmail(message.from) === normalizedEmail;
        
        emailInteractions.push({
          contact_email: normalizedEmail,
          interaction_type: isReceived ? 'email_received' : 'email_sent',
          interaction_date: message.date,
          subject: message.subject,
          gmail_message_id: message.id
        });
      }

      // Get calendar interactions
      const events = await this.calendarService.getEventsWithAttendees([normalizedEmail], {
        daysBack,
        maxResults: 30
      });

      for (const event of events) {
        calendarInteractions.push({
          contact_email: normalizedEmail,
          interaction_type: 'calendar_event',
          interaction_date: event.start,
          subject: event.summary,
          calendar_event_id: event.id
        });
      }

      logger.info('Synced contact-specific interactions', {
        email: this.utilityService.sanitizeForLog(normalizedEmail),
        emailInteractions: emailInteractions.length,
        calendarInteractions: calendarInteractions.length
      });

    } catch (error) {
      logger.error('Failed to sync contact-specific interactions', {
        email: this.utilityService.sanitizeForLog(normalizedEmail),
        error
      });
    }

    return {
      emailInteractions,
      calendarInteractions,
      totalInteractions: emailInteractions.length + calendarInteractions.length
    };
  }

  /**
   * Get recent interaction summary
   */
  async getRecentInteractionSummary(daysBack: number = 7): Promise<{
    totalInteractions: number;
    byType: Record<string, number>;
    topContacts: Array<{
      email: string;
      interactionCount: number;
      lastInteraction: Date;
    }>;
    dailyBreakdown: Array<{
      date: string;
      count: number;
    }>;
  }> {
    try {
      const messages = await this.apiService.getRecentMessages({
        maxResults: 100,
        daysBack
      });

      const events = await this.calendarService.getRecentCalendarEvents({
        maxResults: 50,
        daysBack
      });

      // Count interactions by type
      const byType = {
        email_sent: 0,
        email_received: 0,
        calendar_event: 0
      };

      // Track contact interactions
      const contactInteractions = new Map<string, {
        count: number;
        lastInteraction: Date;
      }>();

      // Track daily breakdown
      const dailyBreakdown = new Map<string, number>();

      // Process emails
      for (const message of messages) {
        const dateKey = message.date.toISOString().split('T')[0];
        dailyBreakdown.set(dateKey, (dailyBreakdown.get(dateKey) || 0) + 1);

        const email = this.utilityService.normalizeEmail(message.from);
        if (this.utilityService.isValidEmail(email)) {
          byType.email_received++;
          
          if (!contactInteractions.has(email)) {
            contactInteractions.set(email, { count: 0, lastInteraction: message.date });
          }
          const contact = contactInteractions.get(email)!;
          contact.count++;
          if (message.date > contact.lastInteraction) {
            contact.lastInteraction = message.date;
          }
        }
      }

      // Process calendar events
      for (const event of events) {
        const dateKey = event.start.toISOString().split('T')[0];
        dailyBreakdown.set(dateKey, (dailyBreakdown.get(dateKey) || 0) + 1);

        byType.calendar_event++;

        for (const attendee of event.attendees) {
          const email = this.utilityService.normalizeEmail(attendee);
          if (this.utilityService.isValidEmail(email)) {
            if (!contactInteractions.has(email)) {
              contactInteractions.set(email, { count: 0, lastInteraction: event.start });
            }
            const contact = contactInteractions.get(email)!;
            contact.count++;
            if (event.start > contact.lastInteraction) {
              contact.lastInteraction = event.start;
            }
          }
        }
      }

      // Get top contacts
      const topContacts = Array.from(contactInteractions.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 10)
        .map(([email, data]) => ({
          email,
          interactionCount: data.count,
          lastInteraction: data.lastInteraction
        }));

      // Format daily breakdown
      const dailyBreakdownArray = Array.from(dailyBreakdown.entries())
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date));

      return {
        totalInteractions: messages.length + events.length,
        byType,
        topContacts,
        dailyBreakdown: dailyBreakdownArray
      };

    } catch (error) {
      logger.error('Failed to get recent interaction summary', { error });
      return {
        totalInteractions: 0,
        byType: { email_sent: 0, email_received: 0, calendar_event: 0 },
        topContacts: [],
        dailyBreakdown: []
      };
    }
  }
}
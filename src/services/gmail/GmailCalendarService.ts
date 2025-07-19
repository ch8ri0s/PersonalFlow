import { google } from 'googleapis';
import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailAuthenticationService } from './GmailAuthenticationService';
import type { CalendarEvent } from './types';

/**
 * GmailCalendarService - Google Calendar API operations
 */
export class GmailCalendarService {
  private calendar: any = null;
  private authService: GmailAuthenticationService;
  private utilityService: GmailUtilityService;

  constructor(authService: GmailAuthenticationService) {
    this.authService = authService;
    this.utilityService = new GmailUtilityService();
  }

  /**
   * Initialize Calendar API client
   */
  async initialize(): Promise<void> {
    const oauth2Client = this.authService.getOAuth2Client();
    if (!oauth2Client) {
      throw new Error('OAuth2 client not available');
    }

    this.calendar = google.calendar({ version: 'v3', auth: oauth2Client });
    logger.info('Gmail Calendar service initialized');
  }

  /**
   * Get recent calendar events
   */
  async getRecentCalendarEvents(options: {
    maxResults?: number;
    daysBack?: number;
    daysForward?: number;
    calendarId?: string;
  } = {}): Promise<CalendarEvent[]> {
    if (!this.calendar) {
      throw new Error('Calendar API not initialized');
    }

    const {
      maxResults = 50,
      daysBack = 30,
      daysForward = 7,
      calendarId = 'primary'
    } = options;

    try {
      // Ensure we have valid credentials
      const refreshed = await this.authService.refreshTokenIfNeeded();
      if (!refreshed) {
        throw new Error('Failed to refresh access token');
      }

      // Calculate time range
      const timeMin = new Date();
      timeMin.setDate(timeMin.getDate() - daysBack);
      
      const timeMax = new Date();
      timeMax.setDate(timeMax.getDate() + daysForward);

      logger.debug('Fetching calendar events', {
        calendarId,
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        maxResults
      });

      const response = await this.calendar.events.list({
        calendarId,
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        maxResults,
        singleEvents: true,
        orderBy: 'startTime'
      });

      const events = response.data.items || [];
      logger.info(`Found ${events.length} calendar events`);

      const calendarEvents: CalendarEvent[] = [];

      for (const event of events) {
        try {
          const calendarEvent = this.parseCalendarEvent(event);
          if (calendarEvent) {
            calendarEvents.push(calendarEvent);
          }
        } catch (error) {
          logger.warn('Failed to parse calendar event', {
            eventId: event.id,
            error: error instanceof Error ? error.message : String(error)
          });
        }
      }

      return calendarEvents;

    } catch (error) {
      logger.error('Failed to get calendar events', { error });
      throw new Error('Failed to fetch calendar events');
    }
  }

  /**
   * Get specific calendar event
   */
  async getCalendarEvent(eventId: string, calendarId: string = 'primary'): Promise<CalendarEvent | null> {
    if (!this.calendar) {
      throw new Error('Calendar API not initialized');
    }

    try {
      const response = await this.calendar.events.get({
        calendarId,
        eventId
      });

      return this.parseCalendarEvent(response.data);

    } catch (error) {
      logger.warn('Failed to get calendar event', {
        eventId,
        calendarId,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  /**
   * Search calendar events
   */
  async searchCalendarEvents(query: string, options: {
    maxResults?: number;
    calendarId?: string;
    timeMin?: Date;
    timeMax?: Date;
  } = {}): Promise<CalendarEvent[]> {
    if (!this.calendar) {
      throw new Error('Calendar API not initialized');
    }

    const {
      maxResults = 50,
      calendarId = 'primary',
      timeMin,
      timeMax
    } = options;

    try {
      const searchParams: any = {
        calendarId,
        q: query,
        maxResults,
        singleEvents: true,
        orderBy: 'startTime'
      };

      if (timeMin) {
        searchParams.timeMin = timeMin.toISOString();
      }

      if (timeMax) {
        searchParams.timeMax = timeMax.toISOString();
      }

      const response = await this.calendar.events.list(searchParams);
      const events = response.data.items || [];

      const calendarEvents: CalendarEvent[] = [];
      for (const event of events) {
        const calendarEvent = this.parseCalendarEvent(event);
        if (calendarEvent) {
          calendarEvents.push(calendarEvent);
        }
      }

      return calendarEvents;

    } catch (error) {
      logger.error('Failed to search calendar events', { query, error });
      throw new Error('Failed to search calendar events');
    }
  }

  /**
   * Get calendar list
   */
  async getCalendarList(): Promise<Array<{
    id: string;
    summary: string;
    description?: string;
    primary?: boolean;
    accessRole: string;
  }>> {
    if (!this.calendar) {
      throw new Error('Calendar API not initialized');
    }

    try {
      const response = await this.calendar.calendarList.list();
      const calendars = response.data.items || [];

      return calendars.map((cal: any) => ({
        id: cal.id,
        summary: cal.summary || '',
        description: cal.description,
        primary: cal.primary || false,
        accessRole: cal.accessRole || ''
      }));

    } catch (error) {
      logger.error('Failed to get calendar list', { error });
      return [];
    }
  }

  /**
   * Get events with specific attendees
   */
  async getEventsWithAttendees(attendeeEmails: string[], options: {
    daysBack?: number;
    daysForward?: number;
    maxResults?: number;
  } = {}): Promise<CalendarEvent[]> {
    const events = await this.getRecentCalendarEvents(options);
    
    return events.filter(event => {
      return event.attendees.some(attendee => 
        attendeeEmails.some(email => 
          this.utilityService.normalizeEmail(attendee) === this.utilityService.normalizeEmail(email)
        )
      );
    });
  }

  /**
   * Extract attendee emails from calendar events
   */
  extractAttendeeEmails(events: CalendarEvent[]): string[] {
    const emails = new Set<string>();
    
    for (const event of events) {
      for (const attendee of event.attendees) {
        const email = this.utilityService.normalizeEmail(attendee);
        if (this.utilityService.isValidEmail(email)) {
          emails.add(email);
        }
      }
    }
    
    return Array.from(emails);
  }

  /**
   * Get meeting frequency with specific attendees
   */
  getMeetingFrequency(events: CalendarEvent[], attendeeEmail: string): {
    totalMeetings: number;
    lastMeeting?: Date;
    firstMeeting?: Date;
    averageFrequency: number; // meetings per month
  } {
    const normalizedEmail = this.utilityService.normalizeEmail(attendeeEmail);
    
    const relevantEvents = events.filter(event =>
      event.attendees.some(attendee =>
        this.utilityService.normalizeEmail(attendee) === normalizedEmail
      )
    );

    if (relevantEvents.length === 0) {
      return {
        totalMeetings: 0,
        averageFrequency: 0
      };
    }

    // Sort by date
    const sortedEvents = relevantEvents.sort((a, b) => a.start.getTime() - b.start.getTime());
    
    const firstMeeting = sortedEvents[0].start;
    const lastMeeting = sortedEvents[sortedEvents.length - 1].start;
    
    // Calculate average frequency (meetings per month)
    const daysBetween = (lastMeeting.getTime() - firstMeeting.getTime()) / (1000 * 60 * 60 * 24);
    const monthsBetween = Math.max(daysBetween / 30, 1); // At least 1 month
    const averageFrequency = relevantEvents.length / monthsBetween;

    return {
      totalMeetings: relevantEvents.length,
      firstMeeting,
      lastMeeting,
      averageFrequency
    };
  }

  /**
   * Parse calendar event from Google Calendar API response
   */
  private parseCalendarEvent(event: any): CalendarEvent | null {
    if (!event.id) {
      return null;
    }

    // Parse start and end times
    let start: Date;
    let end: Date;

    try {
      if (event.start?.dateTime) {
        start = new Date(event.start.dateTime);
      } else if (event.start?.date) {
        start = new Date(event.start.date);
      } else {
        logger.warn('Event has no start time', { eventId: event.id });
        return null;
      }

      if (event.end?.dateTime) {
        end = new Date(event.end.dateTime);
      } else if (event.end?.date) {
        end = new Date(event.end.date);
      } else {
        // Default to 1 hour after start
        end = new Date(start.getTime() + 60 * 60 * 1000);
      }
    } catch (error) {
      logger.warn('Failed to parse event dates', {
        eventId: event.id,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }

    // Extract attendees
    const attendees: string[] = [];
    if (event.attendees) {
      for (const attendee of event.attendees) {
        if (attendee.email && this.utilityService.isValidEmail(attendee.email)) {
          attendees.push(this.utilityService.normalizeEmail(attendee.email));
        }
      }
    }

    // Add organizer if not already in attendees
    if (event.organizer?.email && this.utilityService.isValidEmail(event.organizer.email)) {
      const organizerEmail = this.utilityService.normalizeEmail(event.organizer.email);
      if (!attendees.includes(organizerEmail)) {
        attendees.push(organizerEmail);
      }
    }

    return {
      id: event.id,
      summary: event.summary || 'No Title',
      start,
      end,
      attendees
    };
  }

  /**
   * Get calendar statistics
   */
  async getCalendarStats(daysBack: number = 30): Promise<{
    totalEvents: number;
    totalAttendees: number;
    uniqueAttendees: number;
    averageAttendeesPerEvent: number;
    mostFrequentAttendees: Array<{
      email: string;
      count: number;
    }>;
  }> {
    try {
      const events = await this.getRecentCalendarEvents({ daysBack });
      
      const attendeeCount = new Map<string, number>();
      let totalAttendees = 0;

      for (const event of events) {
        totalAttendees += event.attendees.length;
        
        for (const attendee of event.attendees) {
          const email = this.utilityService.normalizeEmail(attendee);
          attendeeCount.set(email, (attendeeCount.get(email) || 0) + 1);
        }
      }

      const uniqueAttendees = attendeeCount.size;
      const averageAttendeesPerEvent = events.length > 0 ? totalAttendees / events.length : 0;

      // Get most frequent attendees
      const mostFrequentAttendees = Array.from(attendeeCount.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([email, count]) => ({ email, count }));

      return {
        totalEvents: events.length,
        totalAttendees,
        uniqueAttendees,
        averageAttendeesPerEvent,
        mostFrequentAttendees
      };

    } catch (error) {
      logger.error('Failed to get calendar stats', { error });
      return {
        totalEvents: 0,
        totalAttendees: 0,
        uniqueAttendees: 0,
        averageAttendeesPerEvent: 0,
        mostFrequentAttendees: []
      };
    }
  }

  /**
   * Validate calendar connection
   */
  async validateConnection(): Promise<boolean> {
    try {
      const calendars = await this.getCalendarList();
      return calendars.length > 0;
    } catch (error) {
      logger.warn('Calendar API connection validation failed', { error });
      return false;
    }
  }
}
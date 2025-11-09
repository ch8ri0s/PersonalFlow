/**
 * MeetingBuilder - Test data builder for Meeting entities
 *
 * Provides fluent API for creating Meeting entity test data with sensible defaults.
 * Uses snake_case for backend compatibility.
 *
 * @example
 * // Simple meeting
 * const meeting = new MeetingBuilder()
 *   .withTitle('Q4 Planning')
 *   .withStartTime('2024-01-15T14:00:00Z')
 *   .build();
 *
 * @example
 * // Meeting with video platform
 * const meeting = new MeetingBuilder()
 *   .withTitle('Client Demo')
 *   .withStartTime('2024-01-15T14:00:00Z')
 *   .withEndTime('2024-01-15T15:00:00Z')
 *   .withZoom('123-456-7890', 'https://zoom.us/j/1234567890')
 *   .withLocation('Conference Room A')
 *   .withNotes('Prepare demo slides')
 *   .build();
 */

import { v4 as uuidv4 } from 'uuid';
import type { CreateEntityOptions, EntityType } from '../../src/services/kg/EntityServiceFacade';

export class MeetingBuilder {
  private id: string = uuidv4();
  private type: EntityType = 'Meeting';
  private name?: string;
  private data: Record<string, any> = {
    title: 'Test Meeting',
    start_time: new Date().toISOString(),
  };
  private confidence: number = 1.0;
  private source: string = 'test';
  private userId?: string;

  /**
   * Set meeting title
   */
  withTitle(title: string): this {
    this.data.title = title;
    return this;
  }

  /**
   * Set meeting subject (alternative to title)
   */
  withSubject(subject: string): this {
    this.data.subject = subject;
    return this;
  }

  /**
   * Set meeting start time
   */
  withStartTime(startTime: Date | string): this {
    this.data.start_time = typeof startTime === 'string' ? startTime : startTime.toISOString();
    return this;
  }

  /**
   * Set meeting end time
   */
  withEndTime(endTime: Date | string): this {
    this.data.end_time = typeof endTime === 'string' ? endTime : endTime.toISOString();
    return this;
  }

  /**
   * Set meeting duration in minutes
   */
  withDuration(minutes: number): this {
    this.data.duration = minutes;
    return this;
  }

  /**
   * Set meeting location
   */
  withLocation(location: string): this {
    this.data.location = location;
    return this;
  }

  /**
   * Set meeting description
   */
  withDescription(description: string): this {
    this.data.description = description;
    return this;
  }

  /**
   * Set meeting notes
   */
  withNotes(notes: string): this {
    this.data.notes = notes;
    return this;
  }

  /**
   * Set meeting agenda
   */
  withAgenda(agenda: string): this {
    this.data.agenda = agenda;
    return this;
  }

  /**
   * Set meeting status
   */
  withStatus(status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | string): this {
    this.data.status = status;
    return this;
  }

  /**
   * Set meeting type (e.g., 'video', 'in-person', 'phone')
   */
  withMeetingType(meetingType: string): this {
    this.data.meeting_type = meetingType;
    return this;
  }

  /**
   * Add Zoom video platform details
   */
  withZoom(meetingId: string, joinUrl: string, password?: string): this {
    const platform = {
      platform: 'zoom',
      meeting_id: meetingId,
      join_url: joinUrl,
      ...(password && { password }),
    };

    if (!this.data.video_platforms) {
      this.data.video_platforms = [];
    }
    this.data.video_platforms.push(platform);
    return this;
  }

  /**
   * Add Google Meet video platform details
   */
  withGoogleMeet(meetingCode: string, joinUrl: string): this {
    const platform = {
      platform: 'google_meet',
      meeting_code: meetingCode,
      join_url: joinUrl,
    };

    if (!this.data.video_platforms) {
      this.data.video_platforms = [];
    }
    this.data.video_platforms.push(platform);
    return this;
  }

  /**
   * Add Microsoft Teams video platform details
   */
  withTeams(meetingId: string, joinUrl: string): this {
    const platform = {
      platform: 'teams',
      meeting_id: meetingId,
      join_url: joinUrl,
    };

    if (!this.data.video_platforms) {
      this.data.video_platforms = [];
    }
    this.data.video_platforms.push(platform);
    return this;
  }

  /**
   * Add generic video platform
   */
  withVideoPlatform(platform: string, details: Record<string, any>): this {
    const platformData = {
      platform,
      ...details,
    };

    if (!this.data.video_platforms) {
      this.data.video_platforms = [];
    }
    this.data.video_platforms.push(platformData);
    return this;
  }

  /**
   * Set meeting organizer ID
   */
  withOrganizer(organizerId: string): this {
    this.data.organizer_id = organizerId;
    return this;
  }

  /**
   * Set recurring meeting details
   */
  withRecurrence(pattern: 'daily' | 'weekly' | 'monthly' | string, endDate?: Date | string): this {
    this.data.recurrence_pattern = pattern;
    if (endDate) {
      this.data.recurrence_end = typeof endDate === 'string' ? endDate : endDate.toISOString();
    }
    return this;
  }

  /**
   * Set meeting reminder
   */
  withReminder(minutes: number): this {
    this.data.reminder_minutes = minutes;
    return this;
  }

  /**
   * Set calendar source (e.g., 'google', 'outlook', 'apple')
   */
  withCalendarSource(source: string, externalId?: string): this {
    this.data.calendar_source = source;
    if (externalId) {
      this.data.external_calendar_id = externalId;
    }
    return this;
  }

  /**
   * Set confidence score (0-1)
   */
  withConfidence(confidence: number): this {
    this.confidence = Math.max(0, Math.min(1, confidence));
    return this;
  }

  /**
   * Set source of meeting data
   */
  withSource(source: string): this {
    this.source = source;
    return this;
  }

  /**
   * Set user ID who created this meeting
   */
  withUserId(userId: string): this {
    this.userId = userId;
    return this;
  }

  /**
   * Set custom entity ID (useful for relationships)
   */
  withId(id: string): this {
    this.id = id;
    return this;
  }

  /**
   * Set custom property
   */
  withProperty(key: string, value: any): this {
    this.data[key] = value;
    return this;
  }

  /**
   * Set multiple custom properties
   */
  withProperties(properties: Record<string, any>): this {
    this.data = { ...this.data, ...properties };
    return this;
  }

  /**
   * Build the CreateEntityOptions object
   */
  build(): CreateEntityOptions {
    return {
      type: this.type,
      name: this.name,
      data: this.data,
      confidence: this.confidence,
      source: this.source,
      userId: this.userId,
    };
  }

  /**
   * Build entity data only (for direct entity creation)
   */
  buildData(): Record<string, any> {
    return { ...this.data };
  }

  /**
   * Build with explicit name override
   */
  buildWithName(name: string): CreateEntityOptions {
    return {
      ...this.build(),
      name,
    };
  }
}

/**
 * Quick helper for creating default meeting
 */
export function createTestMeeting(title?: string, overrides?: Partial<CreateEntityOptions>): CreateEntityOptions {
  const builder = new MeetingBuilder();
  if (title) {
    builder.withTitle(title);
  }
  if (overrides?.data) {
    builder.withProperties(overrides.data);
  }
  const meeting = builder.build();
  return { ...meeting, ...overrides };
}

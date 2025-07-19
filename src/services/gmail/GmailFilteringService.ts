import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import type { EmailFilterConfig } from './types';

/**
 * GmailFilteringService - Email filtering and classification
 * Implements BDD specification compliance for automated email detection
 */
export class GmailFilteringService {
  private utilityService: GmailUtilityService;

  // Comprehensive automated email patterns (BDD compliant)
  private automatedPatterns = [
    // No-reply and system emails
    'noreply@', 'no-reply@', 'donotreply@', 'do-not-reply@',
    'system@', 'admin@', 'support@', 'notifications@',
    'updates@', 'alerts@', 'newsletter@', 'news@',
    
    // Marketing and promotional
    'marketing@', 'promo@', 'offers@', 'deals@',
    'sales@', 'info@', 'hello@', 'team@',
    
    // Automated services
    'calendar-notification@', 'calendar@',
    'bounce@', 'mailer-daemon@', 'postmaster@',
    'auto@', 'automated@', 'robot@', 'bot@'
  ];

  // Mailing list patterns
  private mailingListPatterns = [
    // Common mailing list indicators
    'listserv', 'majordomo', 'list-', '-list@',
    'announce@', 'announcements@', 'all@',
    'company@', 'team@', 'staff@', 'employees@',
    
    // Newsletter patterns
    'newsletter', 'digest', 'bulletin', 'update',
    'notification', 'alert', 'reminder'
  ];

  // Group email patterns
  private groupEmailPatterns = [
    'team@', 'group@', 'all@', 'everyone@',
    'staff@', 'employees@', 'department@',
    'project@', 'committee@'
  ];

  // Content-based automated indicators
  private automatedContentPatterns = [
    // Unsubscribe links
    /unsubscribe|opt.?out|remove.?me/i,
    
    // Auto-generated headers
    /this.?(is|was).?an?.?automated?.?(message|email|notification)/i,
    /please.?do.?not.?reply/i,
    /this.?mailbox.?is.?not.?monitored/i,
    
    // Calendar/meeting patterns
    /has.?(invited|added).?you.?to/i,
    /meeting.?(request|invitation)/i,
    /calendar.?(event|invitation)/i,
    
    // System notifications
    /system.?(notification|alert|message)/i,
    /automated.?(report|summary|digest)/i
  ];

  constructor() {
    this.utilityService = new GmailUtilityService();
  }

  /**
   * Check if email is automated (BDD specification compliant)
   */
  isAutomatedEmail(
    fromEmail: string, 
    subject: string = '', 
    content: string = '',
    headers: Record<string, string> = {}
  ): boolean {
    if (!fromEmail) return false;

    const normalizedEmail = this.utilityService.normalizeEmail(fromEmail);
    const normalizedSubject = subject.toLowerCase();
    const normalizedContent = content.toLowerCase();

    // Check sender patterns
    if (this.matchesAutomatedSenderPatterns(normalizedEmail)) {
      logger.debug('Email flagged as automated due to sender pattern', { 
        email: this.utilityService.sanitizeForLog(normalizedEmail) 
      });
      return true;
    }

    // Check mailing list patterns
    if (this.matchesMailingListPatterns(normalizedEmail, normalizedSubject)) {
      logger.debug('Email flagged as automated due to mailing list pattern', { 
        email: this.utilityService.sanitizeForLog(normalizedEmail),
        subject: this.utilityService.sanitizeForLog(normalizedSubject)
      });
      return true;
    }

    // Check content patterns
    if (this.matchesAutomatedContentPatterns(normalizedSubject, normalizedContent)) {
      logger.debug('Email flagged as automated due to content pattern', { 
        subject: this.utilityService.sanitizeForLog(normalizedSubject)
      });
      return true;
    }

    // Check headers for automated indicators
    if (this.hasAutomatedHeaders(headers)) {
      logger.debug('Email flagged as automated due to headers');
      return true;
    }

    return false;
  }

  /**
   * Check if email should be filtered out
   */
  isFilteredEmail(
    fromEmail: string,
    subject: string = '',
    content: string = '',
    config: EmailFilterConfig = {}
  ): boolean {
    if (!fromEmail) return true;

    const normalizedEmail = this.utilityService.normalizeEmail(fromEmail);

    // Check exclude patterns
    if (config.excludePatterns) {
      for (const pattern of config.excludePatterns) {
        if (normalizedEmail.includes(pattern.toLowerCase()) || 
            subject.toLowerCase().includes(pattern.toLowerCase())) {
          return true;
        }
      }
    }

    // Check include patterns (if specified, must match at least one)
    if (config.includePatterns && config.includePatterns.length > 0) {
      const matchesInclude = config.includePatterns.some(pattern =>
        normalizedEmail.includes(pattern.toLowerCase()) ||
        subject.toLowerCase().includes(pattern.toLowerCase())
      );
      if (!matchesInclude) {
        return true;
      }
    }

    // Check if it's automated and should be excluded
    if (this.isAutomatedEmail(fromEmail, subject, content)) {
      return true;
    }

    return false;
  }

  /**
   * Check sender patterns for automation
   */
  private matchesAutomatedSenderPatterns(email: string): boolean {
    return this.automatedPatterns.some(pattern => 
      email.includes(pattern.toLowerCase())
    );
  }

  /**
   * Check mailing list patterns
   */
  private matchesMailingListPatterns(email: string, subject: string): boolean {
    // Check email patterns
    const emailMatches = this.mailingListPatterns.some(pattern =>
      email.includes(pattern.toLowerCase())
    );

    // Check subject patterns
    const subjectMatches = this.mailingListPatterns.some(pattern =>
      subject.includes(pattern.toLowerCase())
    );

    // Check for list-style subject prefixes
    const hasListPrefix = /^\[[^\]]+\]/.test(subject);

    return emailMatches || subjectMatches || hasListPrefix;
  }

  /**
   * Check content for automated patterns
   */
  private matchesAutomatedContentPatterns(subject: string, content: string): boolean {
    const textToCheck = `${subject} ${content}`;
    
    return this.automatedContentPatterns.some(pattern =>
      pattern.test(textToCheck)
    );
  }

  /**
   * Check headers for automated indicators
   */
  private hasAutomatedHeaders(headers: Record<string, string>): boolean {
    const automatedHeaderIndicators = [
      'auto-submitted',
      'x-auto-response-suppress',
      'x-autoreply',
      'x-autorespond',
      'precedence: bulk',
      'precedence: list',
      'list-id',
      'list-unsubscribe',
      'x-mailer'
    ];

    const headerString = Object.entries(headers)
      .map(([key, value]) => `${key}: ${value}`)
      .join(' ')
      .toLowerCase();

    return automatedHeaderIndicators.some(indicator =>
      headerString.includes(indicator.toLowerCase())
    );
  }

  /**
   * Check if email is from a group/team address
   */
  isGroupEmail(fromEmail: string): boolean {
    if (!fromEmail) return false;

    const normalizedEmail = this.utilityService.normalizeEmail(fromEmail);
    
    return this.groupEmailPatterns.some(pattern =>
      normalizedEmail.includes(pattern.toLowerCase())
    );
  }

  /**
   * Extract mailing list information
   */
  extractMailingListInfo(headers: Record<string, string>): {
    listId?: string;
    listName?: string;
    unsubscribeUrl?: string;
  } | null {
    const listId = headers['list-id'] || headers['List-Id'];
    const listUnsubscribe = headers['list-unsubscribe'] || headers['List-Unsubscribe'];
    
    if (!listId && !listUnsubscribe) {
      return null;
    }

    const result: any = {};

    if (listId) {
      result.listId = listId;
      
      // Extract list name from list-id
      const nameMatch = listId.match(/^([^<]+)</);
      if (nameMatch) {
        result.listName = nameMatch[1].trim();
      }
    }

    if (listUnsubscribe) {
      // Extract unsubscribe URL
      const urlMatch = listUnsubscribe.match(/<(https?:\/\/[^>]+)>/);
      if (urlMatch) {
        result.unsubscribeUrl = urlMatch[1];
      }
    }

    return result;
  }

  /**
   * Calculate automation confidence score
   */
  calculateAutomationScore(
    fromEmail: string,
    subject: string = '',
    content: string = '',
    headers: Record<string, string> = {}
  ): number {
    let score = 0;
    const maxScore = 100;

    if (!fromEmail) return maxScore; // Unknown sender = likely automated

    const normalizedEmail = this.utilityService.normalizeEmail(fromEmail);
    const normalizedSubject = subject.toLowerCase();
    const normalizedContent = content.toLowerCase();

    // Sender pattern scoring (40 points max)
    if (this.matchesAutomatedSenderPatterns(normalizedEmail)) {
      score += 40;
    }

    // Mailing list pattern scoring (30 points max)
    if (this.matchesMailingListPatterns(normalizedEmail, normalizedSubject)) {
      score += 30;
    }

    // Content pattern scoring (20 points max)
    if (this.matchesAutomatedContentPatterns(normalizedSubject, normalizedContent)) {
      score += 20;
    }

    // Header scoring (10 points max)
    if (this.hasAutomatedHeaders(headers)) {
      score += 10;
    }

    return Math.min(score, maxScore);
  }

  /**
   * Get filtering statistics for analytics
   */
  getFilteringStats(emails: Array<{
    from: string;
    subject?: string;
    content?: string;
    headers?: Record<string, string>;
  }>): {
    total: number;
    automated: number;
    mailingLists: number;
    personal: number;
    automationRate: number;
  } {
    const stats = {
      total: emails.length,
      automated: 0,
      mailingLists: 0,
      personal: 0,
      automationRate: 0
    };

    for (const email of emails) {
      if (this.isAutomatedEmail(email.from, email.subject, email.content, email.headers)) {
        stats.automated++;
        
        if (this.matchesMailingListPatterns(
          this.utilityService.normalizeEmail(email.from),
          (email.subject || '').toLowerCase()
        )) {
          stats.mailingLists++;
        }
      } else {
        stats.personal++;
      }
    }

    stats.automationRate = stats.total > 0 ? (stats.automated / stats.total) * 100 : 0;

    return stats;
  }

  /**
   * Create filtering report for debugging
   */
  createFilteringReport(
    fromEmail: string,
    subject: string = '',
    content: string = '',
    headers: Record<string, string> = {}
  ): {
    isAutomated: boolean;
    automationScore: number;
    triggers: string[];
    confidence: 'high' | 'medium' | 'low';
  } {
    const isAutomated = this.isAutomatedEmail(fromEmail, subject, content, headers);
    const automationScore = this.calculateAutomationScore(fromEmail, subject, content, headers);
    const triggers: string[] = [];

    const normalizedEmail = this.utilityService.normalizeEmail(fromEmail);
    const normalizedSubject = subject.toLowerCase();
    const normalizedContent = content.toLowerCase();

    if (this.matchesAutomatedSenderPatterns(normalizedEmail)) {
      triggers.push('automated_sender_pattern');
    }

    if (this.matchesMailingListPatterns(normalizedEmail, normalizedSubject)) {
      triggers.push('mailing_list_pattern');
    }

    if (this.matchesAutomatedContentPatterns(normalizedSubject, normalizedContent)) {
      triggers.push('automated_content_pattern');
    }

    if (this.hasAutomatedHeaders(headers)) {
      triggers.push('automated_headers');
    }

    let confidence: 'high' | 'medium' | 'low';
    if (automationScore >= 70) {
      confidence = 'high';
    } else if (automationScore >= 40) {
      confidence = 'medium';
    } else {
      confidence = 'low';
    }

    return {
      isAutomated,
      automationScore,
      triggers,
      confidence
    };
  }
}
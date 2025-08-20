// @ts-nocheck
import { google } from 'googleapis';
import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailAuthenticationService } from './GmailAuthenticationService';
import type { GmailMessage } from './types';
import { withApiErrorHandling, withServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { 
  safeExecute, 
  createFailureResult, 
  createSuccessResult,
  ErrorMigrationHelpers 
} from '../../utils/modernErrorHandling';

/**
 * GmailApiService - Gmail API operations and message handling
 */
export class GmailApiService {
  private gmail: any = null;
  private authService: GmailAuthenticationService;
  private utilityService: GmailUtilityService;

  constructor(authService: GmailAuthenticationService) {
    this.authService = authService;
    this.utilityService = new GmailUtilityService();
  }

  /**
   * Initialize Gmail API client
   */
  async initialize(): Promise<void> {
    const oauth2Client = this.authService.getOAuth2Client();
    const clientCheck = ErrorMigrationHelpers.validateCondition(
      !!oauth2Client,
      'OAuth2 client not available',
      { service: 'GmailApiService', operation: 'initialize' }
    );
    if (clientCheck && 'error' in clientCheck) {
      throw new Error(clientCheck.error!);
    }

    this.gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    logger.info('Gmail API service initialized');
  }

  /**
   * Get recent messages with optional filters
   */
  async getRecentMessages(options: {
    maxResults?: number;
    daysBack?: number;
    query?: string;
    includeHeaders?: boolean;
  } = {}): Promise<GmailMessage[]> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    const {
      maxResults = 50,
      daysBack = 30,
      query = '',
      includeHeaders = false
    } = options;

    const result = await withApiErrorHandling(
      async () => {
        // Ensure we have valid credentials
        const refreshed = await this.authService.refreshTokenIfNeeded();
        if (!refreshed) {
          const refreshCheck = ErrorMigrationHelpers.validateCondition(
            false,
            'Failed to refresh access token',
            { service: 'GmailApiService', operation: 'getRecentMessages' }
          );
          if (refreshCheck && 'error' in refreshCheck) {
            throw new Error(refreshCheck.error!);
          }
        }

        // Build search query
        const dateFilter = this.buildDateFilter(daysBack);
        const searchQuery = query ? `${query} ${dateFilter}` : dateFilter;

        logger.debug('Fetching recent Gmail messages', {
          maxResults,
          daysBack,
          query: searchQuery
        });

        // Get message list
        const response = await this.gmail.users.messages.list({
          userId: 'me',
          q: searchQuery,
          maxResults
        });

        const messages = response.data.messages || [];
        logger.info(`Found ${messages.length} Gmail messages`);

        if (messages.length === 0) {
          return [];
        }

        // Fetch full message details with individual error handling
        const detailedMessages: GmailMessage[] = [];
        
        for (const message of messages) {
          const detail = await this.getMessageDetail(message.id, includeHeaders);
          if (detail) {
            detailedMessages.push(detail);
          }
          // getMessageDetail now handles its own errors, so no need for try-catch here
        }

        logger.info(`Successfully processed ${detailedMessages.length} messages`);
        return detailedMessages;
      },
      createErrorContext('get recent Gmail messages', 'GmailApiService', { maxResults, daysBack, query }),
      'Gmail API'
    );

    if (!result.success) {
      const fetchCheck = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Failed to fetch Gmail messages',
        { service: 'GmailApiService', operation: 'getRecentMessages' }
      );
      if (fetchCheck && 'error' in fetchCheck) {
        throw new Error(fetchCheck.error!);
      }
    }

    return result.data || [];
  }

  /**
   * Get detailed message information
   */
  async getMessageDetail(messageId: string, includeHeaders: boolean = false): Promise<GmailMessage | null> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    const result = await withApiErrorHandling(
      async () => {
        const response = await this.gmail.users.messages.get({
          userId: 'me',
          id: messageId,
          format: 'full'
        });

        const message = response.data;
        const headers = this.extractHeaders(message.payload?.headers || []);

        // Extract basic message info
        const from = headers['from'] || '';
        const to = headers['to'] || '';
        const subject = headers['subject'] || '';
        const dateStr = headers['date'] || '';

        // Parse date
        let date: Date;
        try {
          date = new Date(dateStr);
          if (isNaN(date.getTime())) {
            date = new Date(); // Fallback to current date
          }
        } catch {
          date = new Date();
        }

        // Get snippet
        const snippet = message.snippet || '';

        const gmailMessage: GmailMessage = {
          id: messageId,
          threadId: message.threadId || '',
          from: this.utilityService.extractEmail(from),
          to: this.utilityService.extractEmail(to),
          subject,
          date,
          snippet
        };

        // Add additional headers if requested
        if (includeHeaders) {
          (gmailMessage as any).headers = headers;
          (gmailMessage as any).fromName = this.utilityService.extractName(from);
          (gmailMessage as any).toName = this.utilityService.extractName(to);
        }

        return gmailMessage;
      },
      createErrorContext('get Gmail message detail', 'GmailApiService', { messageId, includeHeaders }),
      'Gmail API'
    );

    return result.success ? result.data : null;
  }

  /**
   * Get messages in a specific thread
   */
  async getThreadMessages(threadId: string): Promise<GmailMessage[]> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    try {
      const response = await this.gmail.users.threads.get({
        userId: 'me',
        id: threadId,
        format: 'full'
      });

      const thread = response.data;
      const messages: GmailMessage[] = [];

      for (const message of thread.messages || []) {
        const headers = this.extractHeaders(message.payload?.headers || []);
        
        const from = headers['from'] || '';
        const to = headers['to'] || '';
        const subject = headers['subject'] || '';
        const dateStr = headers['date'] || '';

        let date: Date;
        try {
          date = new Date(dateStr);
          if (isNaN(date.getTime())) {
            date = new Date();
          }
        } catch {
          date = new Date();
        }

        messages.push({
          id: message.id || '',
          threadId: threadId,
          from: this.utilityService.extractEmail(from),
          to: this.utilityService.extractEmail(to),
          subject,
          date,
          snippet: message.snippet || ''
        });
      }

      return messages.sort((a, b) => a.date.getTime() - b.date.getTime());

    } catch (error) {
      logger.error('Failed to get thread messages', { threadId, error });
      const threadCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'Failed to fetch thread messages',
        { service: 'GmailApiService', operation: 'getMessagesByThread' }
      );
      if (threadCheck && 'error' in threadCheck) {
        throw new Error(threadCheck.error!);
      }
    }
  }

  /**
   * Search messages with specific query
   */
  async searchMessages(query: string, maxResults: number = 50): Promise<GmailMessage[]> {
    return this.getRecentMessages({
      query,
      maxResults,
      daysBack: 365, // Search last year for comprehensive results
      includeHeaders: true
    });
  }

  /**
   * Get user profile information
   */
  async getUserProfile(): Promise<{
    emailAddress: string;
    messagesTotal: number;
    threadsTotal: number;
    historyId: string;
  } | null> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    try {
      const response = await this.gmail.users.getProfile({
        userId: 'me'
      });

      return {
        emailAddress: response.data.emailAddress || '',
        messagesTotal: response.data.messagesTotal || 0,
        threadsTotal: response.data.threadsTotal || 0,
        historyId: response.data.historyId || ''
      };

    } catch (error) {
      logger.error('Failed to get user profile', { error });
      return null;
    }
  }

  /**
   * Get message body/content
   */
  async getMessageBody(messageId: string): Promise<{
    textPlain?: string;
    textHtml?: string;
  } | null> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    try {
      const response = await this.gmail.users.messages.get({
        userId: 'me',
        id: messageId,
        format: 'full'
      });

      const message = response.data;
      const result: any = {};

      // Extract body from payload
      const extractBody = (payload: any) => {
        if (payload.body?.data) {
          const mimeType = payload.mimeType;
          const data = Buffer.from(payload.body.data, 'base64').toString('utf-8');
          
          if (mimeType === 'text/plain') {
            result.textPlain = data;
          } else if (mimeType === 'text/html') {
            result.textHtml = data;
          }
        }

        // Handle multipart messages
        if (payload.parts) {
          for (const part of payload.parts) {
            extractBody(part);
          }
        }
      };

      if (message.payload) {
        extractBody(message.payload);
      }

      return Object.keys(result).length > 0 ? result : null;

    } catch (error) {
      logger.warn('Failed to get message body', {
        messageId,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }

  /**
   * Get message attachments info
   */
  async getMessageAttachments(messageId: string): Promise<Array<{
    filename: string;
    mimeType: string;
    size: number;
    attachmentId: string;
  }>> {
    if (!this.gmail) {
      const initCheck = ErrorMigrationHelpers.validateCondition(
      !!this.gmail,
      'Gmail API not initialized',
      { service: 'GmailApiService', operation: 'checkInitialization' }
    );
    if (initCheck && 'error' in initCheck) {
      throw new Error(initCheck.error!);
    };
    }

    try {
      const response = await this.gmail.users.messages.get({
        userId: 'me',
        id: messageId,
        format: 'full'
      });

      const message = response.data;
      const attachments: any[] = [];

      const extractAttachments = (payload: any) => {
        if (payload.filename && payload.body?.attachmentId) {
          attachments.push({
            filename: payload.filename,
            mimeType: payload.mimeType || 'application/octet-stream',
            size: payload.body.size || 0,
            attachmentId: payload.body.attachmentId
          });
        }

        if (payload.parts) {
          for (const part of payload.parts) {
            extractAttachments(part);
          }
        }
      };

      if (message.payload) {
        extractAttachments(message.payload);
      }

      return attachments;

    } catch (error) {
      logger.warn('Failed to get message attachments', {
        messageId,
        error: error instanceof Error ? error.message : String(error)
      });
      return [];
    }
  }

  /**
   * Extract headers from Gmail message
   */
  private extractHeaders(headers: any[]): Record<string, string> {
    const headerMap: Record<string, string> = {};
    
    for (const header of headers) {
      if (header.name && header.value) {
        headerMap[header.name.toLowerCase()] = header.value;
      }
    }
    
    return headerMap;
  }

  /**
   * Build date filter for Gmail search
   */
  private buildDateFilter(daysBack: number): string {
    const date = new Date();
    date.setDate(date.getDate() - daysBack);
    
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    
    return `after:${year}/${month}/${day}`;
  }

  /**
   * Check API rate limits and implement backoff
   */
  private async handleRateLimit(retryCount: number = 0): Promise<void> {
    const maxRetries = 3;
    const baseDelay = 1000; // 1 second
    
    if (retryCount >= maxRetries) {
      const rateLimitCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'Gmail API rate limit exceeded, max retries reached',
        { service: 'GmailApiService', operation: 'executeWithRetry' }
      );
      if (rateLimitCheck && 'error' in rateLimitCheck) {
        throw new Error(rateLimitCheck.error!);
      }
    }
    
    const delay = baseDelay * Math.pow(2, retryCount);
    logger.warn(`Gmail API rate limit hit, retrying in ${delay}ms`, { retryCount });
    
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Validate API connection
   */
  async validateConnection(): Promise<boolean> {
    try {
      const profile = await this.getUserProfile();
      return !!profile;
    } catch (error) {
      logger.warn('Gmail API connection validation failed', { error });
      return false;
    }
  }

  /**
   * Get API usage statistics
   */
  getApiStats(): {
    requestCount: number;
    errorCount: number;
    lastRequestTime?: Date;
  } {
    // This would be implemented with actual tracking
    // For now, return placeholder data
    return {
      requestCount: 0,
      errorCount: 0,
      lastRequestTime: undefined
    };
  }
}
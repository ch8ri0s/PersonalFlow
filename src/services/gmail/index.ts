// @ts-nocheck
// Main Gmail service orchestrator and module exports

// Export all sub-services
export { GmailUtilityService } from './GmailUtilityService';
export { GmailFilteringService } from './GmailFilteringService';
export { GmailAuthenticationService } from './GmailAuthenticationService';
export { GmailApiService } from './GmailApiService';
export { GmailCalendarService } from './GmailCalendarService';
export { GmailContactSuggestionService } from './GmailContactSuggestionService';
export { GmailContactEnrichmentService } from './GmailContactEnrichmentService';
export { GmailSyncService } from './GmailSyncService';
export { GmailFeedbackService } from './GmailFeedbackService';

// Export all types
export type {
  GmailMessage,
  CalendarEvent,
  ContactSuggestion,
  ContactDetail,
  ContactInteraction,
  FeedbackData,
  FeedbackAnalytics,
  GmailAuthConfig,
  GmailTokens,
  SuggestionFilter,
  ContactEnrichmentOptions,
  EmailFilterConfig,
} from './types';

// Main Gmail Service orchestrator
import { BaseService } from '../BaseService';
import { ContactEmailMatcher } from '../ContactEmailMatcher';
import LLMContactAnalyzer from '../LLMContactAnalyzer';
import PromptManager from '../ai/PromptManager';
import { logger } from '../../utils/logger';
// import { ServiceResult } from '../../types/services';

import { GmailAuthenticationService } from './GmailAuthenticationService';
import { GmailApiService } from './GmailApiService';
import { GmailCalendarService } from './GmailCalendarService';
import { GmailContactSuggestionService } from './GmailContactSuggestionService';
import { GmailContactEnrichmentService } from './GmailContactEnrichmentService';
import { GmailSyncService } from './GmailSyncService';
import { GmailFeedbackService } from './GmailFeedbackService';
import { GmailUtilityService } from './GmailUtilityService';
import { GmailFilteringService } from './GmailFilteringService';

import type {
  GmailMessage,
  CalendarEvent,
  ContactSuggestion,
  ContactDetail,
  SuggestionFilter,
  ContactEnrichmentOptions,
  FeedbackData,
  FeedbackAnalytics,
} from './types';

/**
 * Main Gmail Service - Orchestrates all Gmail-related functionality
 *
 * This service coordinates the various Gmail modules:
 * - Authentication and OAuth management
 * - Gmail and Calendar API operations
 * - Contact suggestion generation
 * - Contact enrichment and detail extraction
 * - Interaction synchronization
 * - User feedback and blacklist management
 */
export class GmailService extends BaseService {
  // Core services
  private authService: GmailAuthenticationService;
  private apiService: GmailApiService;
  private calendarService: GmailCalendarService;
  private suggestionService: GmailContactSuggestionService;
  private enrichmentService: GmailContactEnrichmentService;
  private syncService: GmailSyncService;
  private feedbackService: GmailFeedbackService;

  // Utility services
  private utilityService: GmailUtilityService;
  private filteringService: GmailFilteringService;

  // External dependencies
  private emailMatcher: ContactEmailMatcher | null = null;
  private llmAnalyzer: LLMContactAnalyzer | null = null;
  private promptManager: PromptManager | null = null;

  constructor() {
    super('GmailService');

    logger.info('Modular GmailService constructor called');

    // Initialize core services
    this.authService = new GmailAuthenticationService();
    this.apiService = new GmailApiService(this.authService);
    this.calendarService = new GmailCalendarService(this.authService);
    this.suggestionService = new GmailContactSuggestionService(
      this.apiService,
      this.calendarService
    );
    this.enrichmentService = new GmailContactEnrichmentService(
      this.apiService,
      this.calendarService
    );
    this.syncService = new GmailSyncService(
      this.apiService,
      this.calendarService
    );
    this.feedbackService = new GmailFeedbackService();

    // Initialize utility services
    this.utilityService = new GmailUtilityService();
    this.filteringService = new GmailFilteringService();
  }

  /**
   * Initialize the Gmail service and all sub-services
   */
  protected async initializeService(): Promise<void> {
    try {
      logger.info('Initializing Gmail service and sub-services');

      // Initialize authentication first
      await this.authService.initialize();

      // Initialize API services
      await this.apiService.initialize();
      await this.calendarService.initialize();

      // Initialize feedback service
      await this.feedbackService.initialize();

      // Get database service for ContactEmailMatcher
      const DatabaseService = (await import('../database/index')).default;
      const db = await DatabaseService.getInstance();

      this.emailMatcher = new ContactEmailMatcher(db);
      await this.emailMatcher.initialize();

      // Set email matcher in sync service
      this.syncService.setEmailMatcher(this.emailMatcher);

      // Initialize LLM components for enhanced analysis
      try {
        this.promptManager = new PromptManager();
        await this.promptManager.initialize();

        // Note: LLM analysis will be initialized separately by the service manager
        logger.info(
          'Gmail service initialized without LLM analysis (will be set by service manager)'
        );
        this.llmAnalyzer = null;
      } catch (error) {
        logger.warn('Failed to initialize LLM analysis for Gmail service', {
          error: error instanceof Error ? error.message : String(error),
        });
        // Continue without LLM analysis
      }

      logger.info(
        'Gmail service and all sub-services initialized successfully'
      );
    } catch (error) {
      logger.error('Failed to initialize Gmail service', { error });
      throw error;
    }
  }

  /**
   * Set LLM analyzer for enhanced features
   */
  setLLMAnalyzer(llmAnalyzer: LLMContactAnalyzer): void {
    this.llmAnalyzer = llmAnalyzer;
    this.suggestionService.setLLMAnalyzer(llmAnalyzer);
    this.enrichmentService.setLLMAnalyzer(llmAnalyzer);
    logger.info('LLM analyzer configured for Gmail service');
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: any): void {
    this.authService.setBiometricService(biometricService);
    logger.info('Biometric service configured for Gmail authentication');
  }

  /**
   * Force reload of stored credentials - useful after biometric service setup
   */
  async reloadCredentials(): Promise<void> {
    logger.info(
      'Force reloading Gmail credentials after biometric service setup'
    );
    return this.authService.forceReloadCredentials();
  }

  // Authentication methods
  async startOAuthFlow(): Promise<string> {
    return this.authService.startOAuthFlow();
  }

  async handleOAuthCallback(code: string): Promise<void> {
    return this.authService.handleOAuthCallback(code);
  }

  async getConnectionStatus() {
    return this.authService.getConnectionStatus();
  }

  async disconnect(): Promise<void> {
    return this.authService.disconnect();
  }

  // Contact suggestion methods
  async getContactSuggestions(
    filter?: SuggestionFilter
  ): Promise<ContactSuggestion[]> {
    try {
      if (!this.authService.isConnected()) {
        throw new Error('Gmail not connected');
      }

      return await this.suggestionService.getContactSuggestions(filter);
    } catch (error) {
      logger.error('Failed to get contact suggestions', { error });
      return [];
    }
  }

  // Contact enrichment methods
  async getContactDetail(
    email: string,
    options?: ContactEnrichmentOptions
  ): Promise<ContactDetail | null> {
    try {
      if (!this.authService.isConnected()) {
        throw new Error('Gmail not connected');
      }

      return await this.enrichmentService.getContactDetail(email, options);
    } catch (error) {
      logger.error('Failed to get contact detail', { email, error });
      return null;
    }
  }

  // Sync methods
  async syncContactInteractions(options?: {
    daysBack?: number;
    maxMessages?: number;
    maxEvents?: number;
    contactEmails?: string[];
  }) {
    try {
      if (!this.authService.isConnected()) {
        throw new Error('Gmail not connected');
      }

      return await this.syncService.syncContactInteractions(options);
    } catch (error) {
      logger.error('Failed to sync contact interactions', { error });
      return {
        emailInteractions: 0,
        calendarInteractions: 0,
        matchedContacts: 0,
        errors: [error instanceof Error ? error.message : 'Sync failed'],
      };
    }
  }

  // Feedback methods
  async submitFeedback(feedbackData: FeedbackData) {
    return this.feedbackService.submitFeedback(feedbackData);
  }

  async rejectSuggestion(
    suggestionId: string,
    reason?: string,
    permanent?: boolean
  ) {
    return this.feedbackService.rejectSuggestion(
      suggestionId,
      reason,
      permanent
    );
  }

  async undoRejection(suggestionId: string) {
    return this.feedbackService.undoRejection(suggestionId);
  }

  async getFeedbackAnalytics(): Promise<FeedbackAnalytics> {
    return this.feedbackService.getFeedbackAnalytics();
  }

  // Utility methods
  async getRecentMessages(options?: {
    maxResults?: number;
    daysBack?: number;
    query?: string;
  }): Promise<GmailMessage[]> {
    try {
      if (!this.authService.isConnected()) {
        throw new Error('Gmail not connected');
      }

      return await this.apiService.getRecentMessages(options);
    } catch (error) {
      logger.error('Failed to get recent messages', { error });
      return [];
    }
  }

  async getRecentCalendarEvents(options?: {
    maxResults?: number;
    daysBack?: number;
    daysForward?: number;
  }): Promise<CalendarEvent[]> {
    try {
      if (!this.authService.isConnected()) {
        throw new Error('Gmail not connected');
      }

      return await this.calendarService.getRecentCalendarEvents(options);
    } catch (error) {
      logger.error('Failed to get recent calendar events', { error });
      return [];
    }
  }

  // Service statistics and health
  async getServiceStats() {
    try {
      const connectionStatus = await this.authService.getConnectionStatus();
      const syncStats = await this.syncService.getSyncStats();
      const feedbackAnalytics =
        await this.feedbackService.getFeedbackAnalytics();
      const blacklistData = await this.feedbackService.getBlacklistManagement();

      return {
        connection: connectionStatus,
        sync: syncStats,
        feedback: feedbackAnalytics,
        blacklist: blacklistData,
        llmEnabled: !!this.llmAnalyzer,
      };
    } catch (error) {
      logger.error('Failed to get service stats', { error });
      return null;
    }
  }

  /**
   * Health check for the service
   */
  async healthCheck(): Promise<{
    healthy: boolean;
    services: Record<string, boolean>;
    errors: string[];
  }> {
    const services: Record<string, boolean> = {};
    const errors: string[] = [];

    try {
      // Check authentication
      services.authentication = this.authService.isConnected();
      if (!services.authentication) {
        errors.push('Gmail not connected');
      }

      // Check API connectivity
      if (services.authentication) {
        services.gmailApi = await this.apiService.validateConnection();
        services.calendarApi = await this.calendarService.validateConnection();

        if (!services.gmailApi) errors.push('Gmail API connection failed');
        if (!services.calendarApi)
          errors.push('Calendar API connection failed');
      } else {
        services.gmailApi = false;
        services.calendarApi = false;
      }

      // Check LLM availability
      services.llmAnalysis = !!this.llmAnalyzer;

      const healthy =
        services.authentication && services.gmailApi && services.calendarApi;

      return {
        healthy,
        services,
        errors,
      };
    } catch (error) {
      errors.push(
        error instanceof Error ? error.message : 'Health check failed'
      );
      return {
        healthy: false,
        services,
        errors,
      };
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    try {
      // Cleanup callback server and disconnect authentication
      await this.authService.cleanup();

      if (this.authService.isConnected()) {
        await this.authService.disconnect();
      }

      logger.info('Gmail service shut down successfully');
    } catch (error) {
      logger.error('Error during Gmail service shutdown', { error });
      throw error;
    }
  }

  // Legacy method compatibility (maintaining backward compatibility)
  async createContact(): Promise<any> {
    logger.warn(
      'createContact called on GmailService - this should use ContactService'
    );
    return null;
  }

  async getContactById(): Promise<any> {
    logger.warn(
      'getContactById called on GmailService - this should use ContactService'
    );
    return null;
  }

  // Keep some essential utility methods accessible
  extractEmail(emailString: string): string {
    return this.utilityService.extractEmail(emailString);
  }

  extractName(emailString: string): string {
    return this.utilityService.extractName(emailString);
  }

  isAutomatedEmail(
    fromEmail: string,
    subject?: string,
    content?: string
  ): boolean {
    return this.filteringService.isAutomatedEmail(fromEmail, subject, content);
  }
}

// Export the main service as default
export default GmailService;

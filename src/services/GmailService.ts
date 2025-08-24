// @ts-nocheck
/**
 * GmailService - Backward Compatible Wrapper
 *
 * This file maintains the original GmailService API while delegating
 * all operations to the new modular implementation. This ensures backward
 * compatibility during the migration period.
 *
 * Original file (1,781 lines) has been refactored into focused modules:
 * - GmailAuthenticationService: OAuth2 and credential management
 * - GmailApiService: Gmail API operations
 * - GmailCalendarService: Calendar API operations
 * - GmailContactSuggestionService: Contact suggestion generation
 * - GmailContactEnrichmentService: Contact detail enrichment
 * - GmailSyncService: Contact synchronization
 * - GmailFeedbackService: User feedback and blacklist management
 * - GmailUtilityService: Email parsing utilities
 * - GmailFilteringService: Email filtering and classification
 */

import { BaseService } from './BaseService';
// import type LLMContactAnalyzer from './LLMContactAnalyzer';
import type PromptManager from './PromptManager';
import type { ContactSuggestion } from './gmail/types';
import { logger } from '../utils/logger';

// Import the new modular service
import { GmailService as ModularGmailService } from './gmail';

// Re-export types from the modular implementation for backward compatibility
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
} from './gmail/types';

// Legacy types that might be used by existing code
export interface SyncResult {
  success: boolean;
  contactsUpdated: number;
  interactionsCreated: number;
  errors: string[];
  message: string;
}

export interface ConnectionStatus {
  connected: boolean;
  email?: string;
}

// Legacy interfaces for backward compatibility
export interface GmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: Date;
  snippet: string;
}

export interface CalendarEvent {
  id: string;
  summary: string;
  start: Date;
  end: Date;
  attendees: string[];
}

// Import shared ContactSuggestion interface
// (Kept for external modules that depended on old path)
export type { ContactSuggestion as SharedContactSuggestion } from '../types/shared/ContactSuggestion';

export interface ContactDetail {
  id: string;
  name: string;
  email: string;
  frequency: number;
  lastContact: Date;
  source: 'gmail' | 'calendar';
  interactions: {
    emails: Array<{
      id: string;
      subject: string;
      date: Date;
      direction: 'sent' | 'received';
      snippet?: string;
    }>;
    meetings: Array<{
      id: string;
      title: string;
      date: Date;
      attendees: string[];
    }>;
  };
  suggestedFields?: {
    first_name?: string;
    last_name?: string;
    company?: string;
    job_title?: string;
    notes?: string;
  };
}

/**
 * Gmail Service - Backward Compatible Wrapper
 *
 * This class maintains the original GmailService API while delegating
 * all operations to the new modular implementation.
 */
export class GmailService extends BaseService {
  private modularService: ModularGmailService;

  constructor() {
    super('GmailService');

    // Initialize the modular service
    logger.info('GmailService (wrapper) constructor called');
    this.modularService = new ModularGmailService();
  }

  /**
   * Initialize the Gmail service
   */
  protected async initializeService(): Promise<void> {
    logger.info('GmailService.initializeService() called');
    return this.modularService.initialize();
  }

  /**
   * Start OAuth flow for Gmail authentication
   */
  async startOAuthFlow(): Promise<string> {
    return this.modularService.startOAuthFlow();
  }

  /**
   * Handle OAuth callback with authorization code
   */
  async handleOAuthCallback(code: string): Promise<void> {
    return this.modularService.handleOAuthCallback(code);
  }

  /**
   * Get current Gmail connection status
   */
  async getConnectionStatus(): Promise<ConnectionStatus> {
    const status = await this.modularService.getConnectionStatus();
    // Convert modular service response to legacy format
    return {
      connected: status.isConnected || false,
      email: status.userEmail,
    };
  }

  /**
   * Disconnect from Gmail
   */
  async disconnect(): Promise<void> {
    return this.modularService.disconnect();
  }

  /**
   * Get recent Gmail messages
   */
  async getRecentMessages(maxResults: number = 10): Promise<GmailMessage[]> {
    // Map modular service result to legacy format
    const messages = await this.modularService.getRecentMessages(maxResults);
    return messages.map((msg) => ({
      id: msg.id,
      threadId: msg.threadId,
      from: msg.from,
      to: msg.to,
      subject: msg.subject,
      date: msg.date,
      snippet: msg.snippet,
    }));
  }

  /**
   * Get recent calendar events
   */
  async getRecentCalendarEvents(
    maxResults: number = 10
  ): Promise<CalendarEvent[]> {
    // Map modular service result to legacy format
    const events =
      await this.modularService.getRecentCalendarEvents(maxResults);
    return events.map((event) => ({
      id: event.id,
      summary: event.summary,
      start: event.start,
      end: event.end,
      attendees: event.attendees,
    }));
  }

  /**
   * Get contact suggestions from Gmail and Calendar
   */
  async getContactSuggestions(
    limit: number = 10,
    offset: number = 0
  ): Promise<ContactSuggestion[]> {
    const filter = { limit, offset };
    const suggestions = await this.modularService.getContactSuggestions(filter);

    // Map modular service result to legacy format
    return suggestions.map((suggestion) => ({
      id: suggestion.id,
      name: suggestion.name,
      email: suggestion.email,
      frequency: suggestion.frequency,
      lastContact: suggestion.lastContact,
      source: suggestion.source,
      additionalData: suggestion.additionalData || {},
      relevanceScore: suggestion.relevanceScore,
      relationshipType: suggestion.relationshipType,
      suggestedAction: suggestion.suggestedAction,
      analysisMetadata: suggestion.analysisMetadata,
    }));
  }

  /**
   * Get detailed contact information
   */
  async getContactDetail(suggestionId: string): Promise<ContactDetail> {
    const detail = await this.modularService.getContactDetail(suggestionId);

    // Map modular service result to legacy format
    return {
      id: detail.id,
      name: detail.name,
      email: detail.email,
      frequency: detail.frequency,
      lastContact: detail.lastContact,
      source: detail.source,
      interactions: detail.interactions,
      suggestedFields: detail.suggestedFields,
    };
  }

  /**
   * Synchronize contact interactions
   */
  async syncContactInteractions(): Promise<SyncResult> {
    const result = await this.modularService.syncContactInteractions();

    // Map modular service result to legacy format
    return {
      success: result.success,
      contactsUpdated: result.contactsMatched || 0,
      interactionsCreated: result.interactionsRecorded || 0,
      errors: result.errors || [],
      message: result.summary || 'Sync completed',
    };
  }

  /**
   * Get user's Gmail email address
   */
  async getUserEmail(): Promise<string | null> {
    const status = await this.modularService.getConnectionStatus();
    return status.userEmail || null;
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: any): void {
    this.modularService.setBiometricService(biometricService);
  }

  /**
   * Reload credentials from storage - useful after biometric service setup
   */
  async reloadCredentials(): Promise<void> {
    return this.modularService.reloadCredentials();
  }

  /**
   * Set LLM analyzer for enhanced contact analysis
   */
  setLLMAnalyzer(promptManager: PromptManager, aiService: any): void {
    // The modular service expects the LLMContactAnalyzer directly
    // Create a simple adapter if needed, or pass the aiService
    this.modularService.setLLMAnalyzer(aiService);
  }

  /**
   * Reject a contact suggestion
   */
  async rejectSuggestion(
    suggestionId: string,
    email: string,
    reason?: string
  ): Promise<void> {
    return this.modularService.rejectSuggestion(suggestionId, reason);
  }

  /**
   * Undo a suggestion rejection
   */
  async undoRejection(suggestionId: string): Promise<boolean> {
    const result = await this.modularService.undoRejection(suggestionId);
    return result.success;
  }

  /**
   * List all rejected suggestions
   */
  async listAllRejectedSuggestions(): Promise<any[]> {
    const result = await this.modularService.listAllRejectedSuggestions();
    return result.rejectedSuggestions || [];
  }

  /**
   * Reset the blacklist
   */
  async resetBlacklist(): Promise<void> {
    return this.modularService.resetBlacklist();
  }

  /**
   * Get pending undo operations
   */
  async getPendingUndos(): Promise<
    Array<{ suggestionId: string; email: string; expiresAt: Date }>
  > {
    const result = await this.modularService.getPendingUndos();
    return result.pendingUndos || [];
  }

  /**
   * Clean up expired undo operations
   */
  async cleanupExpiredUndos(): Promise<void> {
    return this.modularService.cleanupExpiredUndos();
  }

  /**
   * Get feedback analytics
   */
  async getFeedbackAnalytics(): Promise<any> {
    return this.modularService.getFeedbackAnalytics();
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    return this.modularService.shutdown();
  }

  // Additional methods that might be used by existing code

  /**
   * Check if Gmail is connected
   */
  isConnected(): boolean {
    return this.modularService.isConnected();
  }

  /**
   * Get service statistics
   */
  async getServiceStats(): Promise<any> {
    return this.modularService.getServiceStats();
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{
    healthy: boolean;
    services: Record<string, boolean>;
    errors: string[];
  }> {
    return this.modularService.healthCheck();
  }

  /**
   * Access to the underlying modular service for advanced operations
   */
  getModularService(): ModularGmailService {
    return this.modularService;
  }

  // Legacy utility methods that might be called directly

  /**
   * Extract email from email string
   */
  extractEmail(emailString: string): string {
    return this.modularService.extractEmail(emailString);
  }

  /**
   * Extract name from email string
   */
  extractName(emailString: string): string {
    // This would delegate to the utility service through the modular service
    return this.modularService.getModularService
      ? this.modularService
          .getModularService()
          .utilityService?.extractName(emailString) || ''
      : '';
  }

  // Legacy methods that might be called but should be no-ops or minimal implementations

  /**
   * Initialize OAuth (legacy method)
   */
  private initializeOAuth(): void {
    // This is handled by the modular authentication service
    // Keep as no-op for compatibility
  }

  /**
   * Load stored credentials (legacy method)
   */
  private async loadStoredCredentials(): Promise<void> {
    // This is handled by the modular authentication service
    // Keep as no-op for compatibility
  }

  /**
   * Clear invalid credentials (legacy method)
   */
  private async clearInvalidCredentials(): Promise<void> {
    // This is handled by the modular authentication service
    // Keep as no-op for compatibility
  }

  /**
   * Refresh tokens (legacy method)
   */
  private async refreshTokens(): Promise<void> {
    // This is handled by the modular authentication service
    // Keep as no-op for compatibility
  }

  /**
   * Get blacklisted emails (legacy method)
   */
  private async getBlacklistedEmails(): Promise<string[]> {
    const blacklist = await this.modularService.getBlacklistManagement();
    return blacklist.emails || [];
  }
}

// Export the default class for backward compatibility
export default GmailService;

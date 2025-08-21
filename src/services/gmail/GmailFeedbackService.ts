import { logger } from '../../utils/logger';
import { GmailUtilityService } from './GmailUtilityService';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import type { FeedbackData, FeedbackAnalytics } from './types';

/**
 * GmailFeedbackService - Feedback management and blacklist functionality
 */
export class GmailFeedbackService {
  private utilityService: GmailUtilityService;
  private blacklistedSuggestions = new Set<string>();
  private rejectedSuggestions = new Map<string, { timestamp: Date; reason?: string }>();
  private feedbackHistory: FeedbackData[] = [];
  private undoTimeWindow = 30000; // 30 seconds to undo

  constructor() {
    this.utilityService = new GmailUtilityService();
  }

  /**
   * Initialize feedback service and load stored data
   */
  async initialize(): Promise<ServiceResult<void>> {
    try {
      // In a real implementation, this would load from database
      await this.loadStoredFeedback();
      await this.loadBlacklist();
      
      logger.info('Gmail feedback service initialized', {
        blacklistedCount: this.blacklistedSuggestions.size,
        rejectedCount: this.rejectedSuggestions.size,
        feedbackHistoryCount: this.feedbackHistory.length
      });
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to initialize feedback service', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to initialize feedback service');
    }
  }

  /**
   * Submit feedback for a contact suggestion
   */
  async submitFeedback(feedbackData: FeedbackData): Promise<ServiceResult<{
    canUndo?: boolean;
    undoDeadline?: Date;
  }>> {
    try {
      const normalizedSuggestionId = feedbackData.suggestion_id.toLowerCase();
      
      logger.info('Submitting suggestion feedback', {
        suggestionId: this.utilityService.sanitizeForLog(normalizedSuggestionId),
        action: feedbackData.action,
        hasFeedbackText: !!feedbackData.feedback_text
      });

      // Validate feedback data
      const validation = this.validateFeedbackData(feedbackData);
      if (!validation.isValid) {
        return ServiceResultBuilder.error(validation.error || 'Invalid feedback data');
      }

      // Process different actions
      switch (feedbackData.action) {
        case 'accept':
          return await this.handleAcceptFeedback(feedbackData);
        
        case 'reject':
          return await this.handleRejectFeedback(feedbackData);
        
        case 'defer':
          return await this.handleDeferFeedback(feedbackData);
        
        default:
          return ServiceResultBuilder.error('Invalid feedback action');
      }

    } catch (error) {
      logger.error('Failed to submit feedback', { 
        feedbackData: this.sanitizeFeedbackForLog(feedbackData), 
        error 
      });
      return ServiceResultBuilder.fromError(error, 'Failed to submit feedback');
    }
  }

  /**
   * Reject a contact suggestion (can be undone)
   */
  async rejectSuggestion(
    suggestionId: string, 
    reason?: string, 
    permanent: boolean = false
  ): Promise<ServiceResult<{
    canUndo: boolean;
    undoDeadline?: Date;
  }>> {
    try {
      const normalizedId = suggestionId.toLowerCase();
      const timestamp = new Date();
      
      logger.info('Rejecting contact suggestion', {
        suggestionId: this.utilityService.sanitizeForLog(normalizedId),
        reason,
        permanent
      });

      // Store rejection
      this.rejectedSuggestions.set(normalizedId, {
        timestamp,
        reason
      });

      // Add to blacklist if permanent
      if (permanent) {
        this.blacklistedSuggestions.add(normalizedId);
        await this.saveBlacklist();
      }

      // Store in feedback history
      const feedbackData: FeedbackData = {
        suggestion_id: normalizedId,
        action: 'reject',
        feedback_text: reason,
        timestamp,
        metadata: { permanent }
      };
      
      this.feedbackHistory.push(feedbackData);
      await this.saveFeedbackHistory();

      // Calculate undo deadline
      const undoDeadline = permanent ? undefined : new Date(timestamp.getTime() + this.undoTimeWindow);

      return ServiceResultBuilder.success({
        canUndo: !permanent,
        undoDeadline
      });

    } catch (error) {
      logger.error('Failed to reject suggestion', { suggestionId, reason, error });
      return ServiceResultBuilder.fromError(error, 'Failed to reject suggestion');
    }
  }

  /**
   * Undo a suggestion rejection
   */
  async undoRejection(suggestionId: string): Promise<{
    success: boolean;
    error?: string;
  }> {
    try {
      const normalizedId = suggestionId.toLowerCase();
      
      logger.info('Attempting to undo suggestion rejection', {
        suggestionId: this.utilityService.sanitizeForLog(normalizedId)
      });

      // Check if rejection exists
      const rejection = this.rejectedSuggestions.get(normalizedId);
      if (!rejection) {
        return {
          success: false,
          error: 'No rejection found for this suggestion'
        };
      }

      // Check if still within undo window
      const now = new Date();
      const timeSinceRejection = now.getTime() - rejection.timestamp.getTime();
      
      if (timeSinceRejection > this.undoTimeWindow) {
        return {
          success: false,
          error: 'Undo window has expired'
        };
      }

      // Remove from rejection list
      this.rejectedSuggestions.delete(normalizedId);
      
      // Remove from blacklist if it was added
      this.blacklistedSuggestions.delete(normalizedId);
      await this.saveBlacklist();

      // Add undo event to feedback history
      const undoFeedback: FeedbackData = {
        suggestion_id: normalizedId,
        action: 'accept', // Undo rejection = accept
        feedback_text: 'Undid rejection',
        timestamp: now,
        metadata: { isUndo: true }
      };
      
      this.feedbackHistory.push(undoFeedback);
      await this.saveFeedbackHistory();

      logger.info('Successfully undid suggestion rejection', {
        suggestionId: this.utilityService.sanitizeForLog(normalizedId)
      });

      return { success: true };

    } catch (error) {
      logger.error('Failed to undo rejection', { suggestionId, error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to undo rejection'
      };
    }
  }

  /**
   * Check if a suggestion is blacklisted
   */
  isBlacklisted(suggestionId: string): boolean {
    const normalizedId = suggestionId.toLowerCase();
    return this.blacklistedSuggestions.has(normalizedId);
  }

  /**
   * Check if a suggestion was recently rejected
   */
  wasRecentlyRejected(suggestionId: string): {
    rejected: boolean;
    canUndo: boolean;
    reason?: string;
    rejectedAt?: Date;
  } {
    const normalizedId = suggestionId.toLowerCase();
    const rejection = this.rejectedSuggestions.get(normalizedId);
    
    if (!rejection) {
      return { rejected: false, canUndo: false };
    }

    const now = new Date();
    const timeSinceRejection = now.getTime() - rejection.timestamp.getTime();
    const canUndo = timeSinceRejection <= this.undoTimeWindow;

    return {
      rejected: true,
      canUndo,
      reason: rejection.reason,
      rejectedAt: rejection.timestamp
    };
  }

  /**
   * Get feedback analytics
   */
  async getFeedbackAnalytics(daysBack: number = 30): Promise<FeedbackAnalytics> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysBack);

      // Filter feedback to time range
      const recentFeedback = this.feedbackHistory.filter(
        feedback => feedback.timestamp >= cutoffDate
      );

      const totalFeedback = recentFeedback.length;
      if (totalFeedback === 0) {
        return {
          totalFeedback: 0,
          acceptanceRate: 0,
          rejectionRate: 0,
          commonReasons: []
        };
      }

      // Calculate rates
      const acceptCount = recentFeedback.filter(f => f.action === 'accept').length;
      const rejectCount = recentFeedback.filter(f => f.action === 'reject').length;
      
      const acceptanceRate = (acceptCount / totalFeedback) * 100;
      const rejectionRate = (rejectCount / totalFeedback) * 100;

      // Analyze common reasons
      const reasonCounts = new Map<string, number>();
      
      for (const feedback of recentFeedback) {
        if (feedback.action === 'reject' && feedback.feedback_text) {
          const reason = feedback.feedback_text.toLowerCase().trim();
          reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1);
        }
      }

      const commonReasons = Array.from(reasonCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([reason, count]) => ({ reason, count }));

      return {
        totalFeedback,
        acceptanceRate,
        rejectionRate,
        commonReasons
      };

    } catch (error) {
      logger.error('Failed to get feedback analytics', { error });
      return {
        totalFeedback: 0,
        acceptanceRate: 0,
        rejectionRate: 0,
        commonReasons: []
      };
    }
  }

  /**
   * Clear old feedback data
   */
  async cleanupOldFeedback(daysToKeep: number = 90): Promise<{
    removedCount: number;
    remainingCount: number;
  }> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

      const initialCount = this.feedbackHistory.length;
      
      // Keep only recent feedback
      this.feedbackHistory = this.feedbackHistory.filter(
        feedback => feedback.timestamp >= cutoffDate
      );

      // Clean up old rejections
      const rejectionEntries = Array.from(this.rejectedSuggestions.entries());
      for (const [id, rejection] of rejectionEntries) {
        if (rejection.timestamp < cutoffDate) {
          this.rejectedSuggestions.delete(id);
        }
      }

      const removedCount = initialCount - this.feedbackHistory.length;
      await this.saveFeedbackHistory();

      logger.info('Cleaned up old feedback data', {
        removedCount,
        remainingCount: this.feedbackHistory.length,
        daysToKeep
      });

      return {
        removedCount,
        remainingCount: this.feedbackHistory.length
      };

    } catch (error) {
      logger.error('Failed to cleanup old feedback', { error });
      return {
        removedCount: 0,
        remainingCount: this.feedbackHistory.length
      };
    }
  }

  /**
   * Export feedback data for analysis
   */
  async exportFeedbackData(): Promise<{
    feedbackHistory: FeedbackData[];
    blacklistedSuggestions: string[];
    rejectedSuggestions: Array<{
      suggestionId: string;
      timestamp: Date;
      reason?: string;
    }>;
    analytics: FeedbackAnalytics;
  }> {
    const analytics = await this.getFeedbackAnalytics();
    
    return {
      feedbackHistory: [...this.feedbackHistory],
      blacklistedSuggestions: Array.from(this.blacklistedSuggestions),
      rejectedSuggestions: Array.from(this.rejectedSuggestions.entries()).map(
        ([suggestionId, data]) => ({
          suggestionId,
          timestamp: data.timestamp,
          reason: data.reason
        })
      ),
      analytics
    };
  }

  /**
   * Handle accept feedback
   */
  private async handleAcceptFeedback(feedbackData: FeedbackData): Promise<{
    success: boolean;
    canUndo?: boolean;
    error?: string;
  }> {
    // Remove from rejected/blacklisted if it was there
    const normalizedId = feedbackData.suggestion_id.toLowerCase();
    this.rejectedSuggestions.delete(normalizedId);
    this.blacklistedSuggestions.delete(normalizedId);
    
    // Store feedback
    this.feedbackHistory.push(feedbackData);
    await this.saveFeedbackHistory();
    await this.saveBlacklist();

    return { success: true, canUndo: false };
  }

  /**
   * Handle reject feedback
   */
  private async handleRejectFeedback(feedbackData: FeedbackData): Promise<{
    success: boolean;
    canUndo: boolean;
    undoDeadline?: Date;
    error?: string;
  }> {
    const permanent = feedbackData.metadata?.permanent === true;
    
    const result = await this.rejectSuggestion(
      feedbackData.suggestion_id,
      feedbackData.feedback_text,
      permanent
    );

    if (!result.success) {
      return {
        success: false,
        canUndo: false,
        error: result.error
      };
    }

    return {
      success: true,
      canUndo: result.data!.canUndo,
      undoDeadline: result.data!.undoDeadline
    };
  }

  /**
   * Handle defer feedback
   */
  private async handleDeferFeedback(feedbackData: FeedbackData): Promise<{
    success: boolean;
    canUndo?: boolean;
    error?: string;
  }> {
    // Store feedback but don't blacklist
    this.feedbackHistory.push(feedbackData);
    await this.saveFeedbackHistory();

    return { success: true, canUndo: false };
  }

  /**
   * Validate feedback data
   */
  private validateFeedbackData(feedbackData: FeedbackData): {
    isValid: boolean;
    error?: string;
  } {
    if (!feedbackData.suggestion_id || feedbackData.suggestion_id.trim().length === 0) {
      return { isValid: false, error: 'Suggestion ID is required' };
    }

    if (!['accept', 'reject', 'defer'].includes(feedbackData.action)) {
      return { isValid: false, error: 'Invalid feedback action' };
    }

    if (feedbackData.feedback_text && feedbackData.feedback_text.length > 1000) {
      return { isValid: false, error: 'Feedback text too long (max 1000 characters)' };
    }

    return { isValid: true };
  }

  /**
   * Sanitize feedback data for logging
   */
  private sanitizeFeedbackForLog(feedbackData: FeedbackData): any {
    return {
      suggestion_id: this.utilityService.sanitizeForLog(feedbackData.suggestion_id),
      action: feedbackData.action,
      hasFeedbackText: !!feedbackData.feedback_text,
      timestamp: feedbackData.timestamp.toISOString()
    };
  }

  /**
   * Load stored feedback (placeholder - would use database)
   */
  private async loadStoredFeedback(): Promise<void> {
    // In a real implementation, this would load from database/storage
    // For now, we start with empty state
    logger.debug('Loading stored feedback data');
  }

  /**
   * Save feedback history (placeholder - would use database)
   */
  private async saveFeedbackHistory(): Promise<void> {
    // In a real implementation, this would save to database/storage
    logger.debug('Saving feedback history', {
      count: this.feedbackHistory.length
    });
  }

  /**
   * Load blacklist (placeholder - would use database)
   */
  private async loadBlacklist(): Promise<void> {
    // In a real implementation, this would load from database/storage
    logger.debug('Loading blacklist data');
  }

  /**
   * Save blacklist (placeholder - would use database)
   */
  private async saveBlacklist(): Promise<void> {
    // In a real implementation, this would save to database/storage
    logger.debug('Saving blacklist data', {
      count: this.blacklistedSuggestions.size
    });
  }

  /**
   * Get blacklist management interface data
   */
  async getBlacklistManagement(): Promise<{
    blacklistedCount: number;
    recentlyRejectedCount: number;
    pendingUndoCount: number;
    blacklistedSuggestions: Array<{
      suggestionId: string;
      addedDate?: Date;
      reason?: string;
    }>;
  }> {
    const now = new Date();
    let pendingUndoCount = 0;

    // Count suggestions that can still be undone
    for (const [, rejection] of this.rejectedSuggestions) {
      if (now.getTime() - rejection.timestamp.getTime() <= this.undoTimeWindow) {
        pendingUndoCount++;
      }
    }

    // Get blacklisted suggestions with metadata
    const blacklistedSuggestions = Array.from(this.blacklistedSuggestions).map(id => {
      // Find when it was added from feedback history
      const feedbackEntry = this.feedbackHistory
        .filter(f => f.suggestion_id === id && f.action === 'reject')
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())[0];

      return {
        suggestionId: id,
        addedDate: feedbackEntry?.timestamp,
        reason: feedbackEntry?.feedback_text
      };
    });

    return {
      blacklistedCount: this.blacklistedSuggestions.size,
      recentlyRejectedCount: this.rejectedSuggestions.size,
      pendingUndoCount,
      blacklistedSuggestions
    };
  }

  /**
   * Remove from blacklist
   */
  async removeFromBlacklist(suggestionId: string): Promise<{
    success: boolean;
    error?: string;
  }> {
    try {
      const normalizedId = suggestionId.toLowerCase();
      
      if (!this.blacklistedSuggestions.has(normalizedId)) {
        return {
          success: false,
          error: 'Suggestion not found in blacklist'
        };
      }

      this.blacklistedSuggestions.delete(normalizedId);
      this.rejectedSuggestions.delete(normalizedId);
      
      await this.saveBlacklist();

      // Log the removal
      const removalFeedback: FeedbackData = {
        suggestion_id: normalizedId,
        action: 'accept',
        feedback_text: 'Removed from blacklist',
        timestamp: new Date(),
        metadata: { removedFromBlacklist: true }
      };
      
      this.feedbackHistory.push(removalFeedback);
      await this.saveFeedbackHistory();

      logger.info('Removed suggestion from blacklist', {
        suggestionId: this.utilityService.sanitizeForLog(normalizedId)
      });

      return { success: true };

    } catch (error) {
      logger.error('Failed to remove from blacklist', { suggestionId, error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to remove from blacklist'
      };
    }
  }
}
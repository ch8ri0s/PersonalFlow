// src/utils/linkedInDebugUtils.ts
import { logger } from './logger';
import { ProfileCandidate } from '../services/LinkedInScrapingDebugService';

export interface DebugConfiguration {
  defaultConfidenceThreshold: number;
  maxCandidatesPerSearch: number;
  defaultTimeout: number;
  screenshotFormat: 'png' | 'jpeg';
  screenshotQuality: number;
  debugToolbarEnabled: boolean;
  networkLoggingEnabled: boolean;
  autoSaveDebugSessions: boolean;
}

export interface ProfileMatchAnalysis {
  exactMatches: ProfileCandidate[];
  partialMatches: ProfileCandidate[];
  lowConfidenceMatches: ProfileCandidate[];
  bestMatch: ProfileCandidate | null;
  recommendation: 'auto_select' | 'manual_review' | 'no_match';
  reasons: string[];
}

/**
 * Utility functions for LinkedIn debug operations
 */
export class LinkedInDebugUtils {
  private static readonly DEFAULT_CONFIG: DebugConfiguration = {
    defaultConfidenceThreshold: 0.8,
    maxCandidatesPerSearch: 5,
    defaultTimeout: 300000, // 5 minutes
    screenshotFormat: 'png',
    screenshotQuality: 0.8,
    debugToolbarEnabled: true,
    networkLoggingEnabled: true,
    autoSaveDebugSessions: true
  };

  /**
   * Analyze profile match candidates and provide recommendations
   */
  static analyzeProfileMatches(
    candidates: ProfileCandidate[],
    query: string,
    confidenceThreshold: number = 0.8
  ): ProfileMatchAnalysis {
    if (!candidates || candidates.length === 0) {
      return {
        exactMatches: [],
        partialMatches: [],
        lowConfidenceMatches: [],
        bestMatch: null,
        recommendation: 'no_match',
        reasons: ['No profile candidates found in search results']
      };
    }

    // Sort candidates by confidence score
    const sortedCandidates = [...candidates].sort((a, b) => b.confidenceScore - a.confidenceScore);
    
    // Categorize matches
    const exactMatches = sortedCandidates.filter(c => c.confidenceScore >= 0.9);
    const partialMatches = sortedCandidates.filter(c => c.confidenceScore >= confidenceThreshold && c.confidenceScore < 0.9);
    const lowConfidenceMatches = sortedCandidates.filter(c => c.confidenceScore < confidenceThreshold);
    
    const bestMatch = sortedCandidates[0];
    const reasons: string[] = [];
    let recommendation: 'auto_select' | 'manual_review' | 'no_match';

    // Determine recommendation
    if (exactMatches.length === 1) {
      recommendation = 'auto_select';
      reasons.push(`Single high-confidence match found (${Math.round(bestMatch.confidenceScore * 100)}%)`);
    } else if (exactMatches.length > 1) {
      recommendation = 'manual_review';
      reasons.push(`Multiple high-confidence matches found (${exactMatches.length} candidates)`);
    } else if (partialMatches.length === 1 && lowConfidenceMatches.length === 0) {
      recommendation = 'auto_select';
      reasons.push(`Single good match above threshold (${Math.round(bestMatch.confidenceScore * 100)}%)`);
    } else if (partialMatches.length > 0) {
      recommendation = 'manual_review';
      reasons.push(`Multiple partial matches found, user review recommended`);
    } else {
      recommendation = 'no_match';
      reasons.push(`No matches above confidence threshold (${Math.round(confidenceThreshold * 100)}%)`);
    }

    // Add detailed analysis
    if (bestMatch) {
      reasons.push(`Best match: ${bestMatch.name} - ${bestMatch.matchReason}`);
      
      if (bestMatch.company) {
        reasons.push(`Company context available: ${bestMatch.company}`);
      }
      
      if (bestMatch.location) {
        reasons.push(`Location context: ${bestMatch.location}`);
      }
    }

    return {
      exactMatches,
      partialMatches,
      lowConfidenceMatches,
      bestMatch,
      recommendation,
      reasons
    };
  }

  /**
   * Generate human-readable search summary
   */
  static generateSearchSummary(
    query: string,
    candidates: ProfileCandidate[],
    selectedProfile: ProfileCandidate | null,
    executionTime: number
  ): string {
    const analysis = this.analyzeProfileMatches(candidates, query);
    
    let summary = `🔍 LinkedIn Search Summary\n`;
    summary += `Query: "${query}"\n`;
    summary += `Execution Time: ${Math.round(executionTime / 1000)}s\n\n`;
    
    summary += `📊 Results:\n`;
    summary += `• Total Candidates: ${candidates.length}\n`;
    summary += `• High Confidence (>90%): ${analysis.exactMatches.length}\n`;
    summary += `• Good Matches (>80%): ${analysis.partialMatches.length}\n`;
    summary += `• Low Confidence (<80%): ${analysis.lowConfidenceMatches.length}\n\n`;
    
    if (selectedProfile) {
      summary += `✅ Selected Profile:\n`;
      summary += `• Name: ${selectedProfile.name}\n`;
      summary += `• Confidence: ${Math.round(selectedProfile.confidenceScore * 100)}%\n`;
      summary += `• Reason: ${selectedProfile.matchReason}\n`;
      if (selectedProfile.company) summary += `• Company: ${selectedProfile.company}\n`;
      if (selectedProfile.location) summary += `• Location: ${selectedProfile.location}\n`;
    } else {
      summary += `❌ No Profile Selected\n`;
    }
    
    summary += `\n💡 Recommendation: ${analysis.recommendation.replace('_', ' ').toUpperCase()}\n`;
    analysis.reasons.forEach(reason => {
      summary += `• ${reason}\n`;
    });
    
    return summary;
  }

  /**
   * Create optimized scraping options based on query analysis
   */
  static createOptimizedOptions(
    query: string,
    userPreferences: Partial<DebugConfiguration> = {}
  ): any {
    const config = { ...this.DEFAULT_CONFIG, ...userPreferences };
    
    // Analyze query complexity
    const queryWords = query.trim().split(/\s+/);
    const hasCompanyInfo = query.toLowerCase().includes('at ') || 
                          query.toLowerCase().includes(' inc') ||
                          query.toLowerCase().includes(' corp') ||
                          query.toLowerCase().includes(' ltd');
    
    const isCommonName = this.isCommonName(queryWords[0], queryWords[queryWords.length - 1]);
    const isLinkedInUrl = query.includes('linkedin.com');
    
    // Adjust confidence threshold based on query
    let confidenceThreshold = config.defaultConfidenceThreshold;
    
    if (isLinkedInUrl) {
      confidenceThreshold = 0.95; // Very high for direct URLs
    } else if (isCommonName && !hasCompanyInfo) {
      confidenceThreshold = 0.9; // Higher threshold for common names
    } else if (hasCompanyInfo) {
      confidenceThreshold = 0.7; // Lower threshold when we have company context
    }
    
    // Determine if manual selection should be preferred
    const preferManualSelection = isCommonName && !hasCompanyInfo && !isLinkedInUrl;
    
    return {
      debug: false,
      visible: false,
      autoSelectProfile: !preferManualSelection,
      confidenceThreshold,
      maxCandidates: config.maxCandidatesPerSearch,
      timeout: config.defaultTimeout
    };
  }

  /**
   * Check if a name is commonly used (higher chance of false positives)
   */
  private static isCommonName(firstName?: string, lastName?: string): boolean {
    if (!firstName || !lastName) return false;
    
    const commonFirstNames = [
      'john', 'jane', 'michael', 'sarah', 'david', 'mary', 'james', 'jennifer',
      'robert', 'linda', 'william', 'elizabeth', 'richard', 'barbara', 'joseph',
      'susan', 'thomas', 'jessica', 'christopher', 'karen', 'charles', 'nancy'
    ];
    
    const commonLastNames = [
      'smith', 'johnson', 'williams', 'brown', 'jones', 'garcia', 'miller',
      'davis', 'rodriguez', 'martinez', 'hernandez', 'lopez', 'gonzalez',
      'wilson', 'anderson', 'thomas', 'taylor', 'moore', 'jackson', 'martin'
    ];
    
    return commonFirstNames.includes(firstName.toLowerCase()) ||
           commonLastNames.includes(lastName.toLowerCase());
  }

  /**
   * Format debug session results for export
   */
  static formatDebugSessionExport(sessionData: {
    sessionId: string;
    query: string;
    candidates: ProfileCandidate[];
    selectedProfile: ProfileCandidate | null;
    screenshots: string[];
    networkLogs: string[];
    startTime: number;
    endTime: number;
  }): any {
    const duration = sessionData.endTime - sessionData.startTime;
    const analysis = this.analyzeProfileMatches(sessionData.candidates, sessionData.query);
    
    return {
      metadata: {
        sessionId: sessionData.sessionId,
        query: sessionData.query,
        timestamp: new Date(sessionData.startTime).toISOString(),
        duration: Math.round(duration / 1000),
        version: '1.0'
      },
      
      results: {
        totalCandidates: sessionData.candidates.length,
        selectedProfile: sessionData.selectedProfile,
        recommendation: analysis.recommendation,
        analysis: analysis.reasons
      },
      
      candidates: sessionData.candidates.map(candidate => ({
        name: candidate.name,
        headline: candidate.headline,
        company: candidate.company,
        location: candidate.location,
        confidenceScore: Math.round(candidate.confidenceScore * 100),
        matchReason: candidate.matchReason,
        profileUrl: candidate.profileUrl
      })),
      
      debugData: {
        screenshotCount: sessionData.screenshots.length,
        networkRequestCount: sessionData.networkLogs.length,
        keyNetworkRequests: sessionData.networkLogs
          .filter(log => log.includes('search') || log.includes('profile'))
          .slice(0, 10) // Keep first 10 relevant requests
      },
      
      summary: this.generateSearchSummary(
        sessionData.query,
        sessionData.candidates,
        sessionData.selectedProfile,
        duration
      )
    };
  }

  /**
   * Validate profile candidate data quality
   */
  static validateCandidateQuality(candidate: ProfileCandidate): {
    isValid: boolean;
    issues: string[];
    score: number;
  } {
    const issues: string[] = [];
    let score = 1.0;
    
    // Check required fields
    if (!candidate.name || candidate.name.trim().length < 2) {
      issues.push('Missing or invalid name');
      score -= 0.5;
    }
    
    if (!candidate.profileUrl || !candidate.profileUrl.includes('linkedin.com')) {
      issues.push('Missing or invalid LinkedIn profile URL');
      score -= 0.3;
    }
    
    // Check data quality indicators
    if (!candidate.headline || candidate.headline.trim().length < 5) {
      issues.push('Missing or very short headline');
      score -= 0.1;
    }
    
    if (!candidate.company || candidate.company.trim().length < 2) {
      issues.push('Missing company information');
      score -= 0.05;
    }
    
    if (!candidate.location || candidate.location.trim().length < 2) {
      issues.push('Missing location information');
      score -= 0.05;
    }
    
    // Check for suspicious patterns
    if (candidate.name.includes('LinkedIn') || candidate.name.includes('Profile')) {
      issues.push('Suspicious name pattern detected');
      score -= 0.2;
    }
    
    if (candidate.headline && candidate.headline.toLowerCase().includes('see more')) {
      issues.push('Truncated headline detected');
      score -= 0.1;
    }
    
    return {
      isValid: score > 0.5 && issues.length < 3,
      issues,
      score: Math.max(0, score)
    };
  }

  /**
   * Get default debug configuration
   */
  static getDefaultConfiguration(): DebugConfiguration {
    return { ...this.DEFAULT_CONFIG };
  }

  /**
   * Create debug-friendly error message
   */
  static createDebugErrorMessage(
    error: Error,
    context: {
      query?: string;
      step?: string;
      sessionId?: string;
      candidatesFound?: number;
    }
  ): string {
    let message = `🐛 Debug Error Report\n\n`;
    message += `Error: ${error.message}\n`;
    
    if (context.query) message += `Query: "${context.query}"\n`;
    if (context.step) message += `Step: ${context.step}\n`;
    if (context.sessionId) message += `Session: ${context.sessionId}\n`;
    if (context.candidatesFound !== undefined) message += `Candidates Found: ${context.candidatesFound}\n`;
    
    message += `\nStack Trace:\n${error.stack || 'Not available'}\n`;
    
    message += `\n💡 Troubleshooting Tips:\n`;
    
    if (error.message.toLowerCase().includes('timeout')) {
      message += `• Try increasing the timeout value\n`;
      message += `• Check network connectivity\n`;
      message += `• Verify LinkedIn is accessible\n`;
    }
    
    if (error.message.toLowerCase().includes('login') || error.message.toLowerCase().includes('auth')) {
      message += `• Check LinkedIn credentials\n`;
      message += `• Complete 2FA if required\n`;
      message += `• Verify account is not locked\n`;
    }
    
    if (error.message.toLowerCase().includes('profile') || error.message.toLowerCase().includes('search')) {
      message += `• Try a more specific search query\n`;
      message += `• Check if the profile exists\n`;
      message += `• Use manual selection mode\n`;
    }
    
    return message;
  }
}

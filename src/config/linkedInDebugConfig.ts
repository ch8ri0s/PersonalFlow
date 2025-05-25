// src/config/linkedInDebugConfig.ts
import { LinkedInDebugUtils } from '../utils/linkedInDebugUtils';

/**
 * LinkedIn Debug Configuration
 * Centralized settings for debug capabilities
 */
export const LINKEDIN_DEBUG_CONFIG = {
  // Default scraping behavior
  scraping: {
    confidenceThreshold: 0.8,
    maxCandidatesPerSearch: 5,
    defaultTimeout: 300000, // 5 minutes
    retryAttempts: 3,
    retryDelay: 2000, // 2 seconds
  },

  // Debug session settings
  debug: {
    toolbarEnabled: true,
    networkLoggingEnabled: true,
    screenshotFormat: 'png' as const,
    screenshotQuality: 0.8,
    maxScreenshots: 10,
    maxNetworkLogs: 100,
    autoSaveDebugSessions: false,
    debugSessionTimeout: 600000, // 10 minutes
  },

  // Manual selection UI settings
  manualSelection: {
    selectionTimeout: 60000, // 1 minute
    maxDisplayCandidates: 8,
    showProfileImages: true,
    showConfidenceScores: true,
    showMatchReasons: true,
    enableKeyboardNavigation: true,
  },

  // Browser automation settings
  browser: {
    defaultWidth: 1400,
    defaultHeight: 1000,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    headless: false,
    devtools: false,
    slowMo: 100,
  },

  // 2FA handling settings
  twoFactor: {
    detectionTimeout: 10000,
    completionTimeout: 300000,
    checkInterval: 3000,
    autoShow: true,
    enableNotifications: false,
  }
};

/**
 * Debug mode presets for different use cases
 */
export const DEBUG_PRESETS = {
  development: {
    debug: true,
    visible: true,
    autoSelectProfile: false,
    confidenceThreshold: 0.7,
    timeout: 600000
  },

  production: {
    debug: false,
    visible: false,
    autoSelectProfile: true,
    confidenceThreshold: 0.8,
    timeout: 300000
  },

  testing: {
    debug: true,
    visible: false,
    autoSelectProfile: false,
    confidenceThreshold: 0.6,
    timeout: 120000
  }
};

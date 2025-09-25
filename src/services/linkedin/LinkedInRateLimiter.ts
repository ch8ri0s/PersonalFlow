/**
 * LinkedIn Rate Limiter
 *
 * Implements rate limiting and request throttling to respect LinkedIn's servers
 * and avoid detection. Ensures human-like browsing patterns.
 */

import { logger } from '../../utils/logger';
import Database from 'better-sqlite3';
import path from 'path';
import { app } from 'electron';

interface RateLimitConfig {
  profilesPerHour: number;
  profilesPerDay: number;
  companiesPerHour: number;
  companiesPerDay: number;
  minDelayBetweenRequests: number; // milliseconds
  maxDelayBetweenRequests: number; // milliseconds
  backoffMultiplier: number;
}

interface RequestRecord {
  type: 'profile' | 'company';
  timestamp: number;
}

/**
 * Rate limiter for LinkedIn requests
 */
export class LinkedInRateLimiter {
  private config: RateLimitConfig;
  private requestHistory: RequestRecord[] = [];
  private lastRequestTime: number = 0;
  private consecutiveErrors: number = 0;
  private db: Database.Database | null = null;

  constructor() {
    this.config = {
      profilesPerHour: 10,
      profilesPerDay: 50,
      companiesPerHour: 10,
      companiesPerDay: 30,
      minDelayBetweenRequests: 3000, // 3 seconds
      maxDelayBetweenRequests: 8000, // 8 seconds
      backoffMultiplier: 2
    };

    // Initialize SQLite database
    this.initializeDatabase();

    // Load request history from storage if needed
    this.loadRequestHistory();
  }

  /**
   * Check if a request can be made based on rate limits
   */
  async checkLimit(type: 'profile' | 'company'): Promise<boolean> {
    this.cleanOldRecords();

    const now = Date.now();
    const hourAgo = now - 3600000; // 1 hour in ms
    const dayAgo = now - 86400000; // 24 hours in ms

    // Count requests in the last hour and day
    const hourlyRequests = this.requestHistory.filter(
      r => r.type === type && r.timestamp > hourAgo
    ).length;

    const dailyRequests = this.requestHistory.filter(
      r => r.type === type && r.timestamp > dayAgo
    ).length;

    // Check limits
    if (type === 'profile') {
      if (hourlyRequests >= this.config.profilesPerHour) {
        logger.warn('LinkedIn profile hourly rate limit reached', {
          hourlyRequests,
          limit: this.config.profilesPerHour
        });
        return false;
      }

      if (dailyRequests >= this.config.profilesPerDay) {
        logger.warn('LinkedIn profile daily rate limit reached', {
          dailyRequests,
          limit: this.config.profilesPerDay
        });
        return false;
      }
    } else {
      if (hourlyRequests >= this.config.companiesPerHour) {
        logger.warn('LinkedIn company hourly rate limit reached', {
          hourlyRequests,
          limit: this.config.companiesPerHour
        });
        return false;
      }

      if (dailyRequests >= this.config.companiesPerDay) {
        logger.warn('LinkedIn company daily rate limit reached', {
          dailyRequests,
          limit: this.config.companiesPerDay
        });
        return false;
      }
    }

    // Enforce minimum delay between requests
    await this.enforceDelay();

    return true;
  }

  /**
   * Record a successful request
   */
  async recordRequest(type: 'profile' | 'company'): Promise<void> {
    const record: RequestRecord = {
      type,
      timestamp: Date.now()
    };

    this.requestHistory.push(record);
    this.lastRequestTime = record.timestamp;
    this.consecutiveErrors = 0; // Reset error counter on success

    // Persist history if needed
    this.saveRequestHistory();

    logger.debug('LinkedIn request recorded', {
      type,
      totalRequests: this.requestHistory.length,
      hourlyCount: this.getHourlyCount(type),
      dailyCount: this.getDailyCount(type)
    });
  }

  /**
   * Record an error and apply backoff
   */
  recordError(): void {
    this.consecutiveErrors++;
    logger.warn('LinkedIn request error recorded', {
      consecutiveErrors: this.consecutiveErrors
    });
  }

  /**
   * Enforce delay between requests with randomization
   */
  private async enforceDelay(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;

    // Calculate delay with backoff for errors
    let baseDelay = this.config.minDelayBetweenRequests;
    if (this.consecutiveErrors > 0) {
      baseDelay *= Math.pow(this.config.backoffMultiplier, this.consecutiveErrors);
    }

    // Add randomization to appear more human
    const randomFactor = Math.random() * 0.5 + 0.75; // 0.75 to 1.25
    const actualDelay = Math.min(
      baseDelay * randomFactor,
      this.config.maxDelayBetweenRequests
    );

    if (timeSinceLastRequest < actualDelay) {
      const waitTime = actualDelay - timeSinceLastRequest;
      logger.debug(`Waiting ${Math.round(waitTime)}ms before next LinkedIn request`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
  }

  /**
   * Get hourly count for a request type
   */
  private getHourlyCount(type: 'profile' | 'company'): number {
    const hourAgo = Date.now() - 3600000;
    return this.requestHistory.filter(
      r => r.type === type && r.timestamp > hourAgo
    ).length;
  }

  /**
   * Get daily count for a request type
   */
  private getDailyCount(type: 'profile' | 'company'): number {
    const dayAgo = Date.now() - 86400000;
    return this.requestHistory.filter(
      r => r.type === type && r.timestamp > dayAgo
    ).length;
  }

  /**
   * Clean records older than 24 hours
   */
  private cleanOldRecords(): void {
    const dayAgo = Date.now() - 86400000;
    const before = this.requestHistory.length;

    this.requestHistory = this.requestHistory.filter(
      r => r.timestamp > dayAgo
    );

    const removed = before - this.requestHistory.length;
    if (removed > 0) {
      logger.debug(`Cleaned ${removed} old LinkedIn request records`);
    }
  }

  /**
   * Get time until rate limit resets
   */
  getTimeUntilReset(type: 'profile' | 'company'): { hourly: number; daily: number } {
    this.cleanOldRecords();

    const now = Date.now();
    const hourAgo = now - 3600000;
    const dayAgo = now - 86400000;

    // Find oldest request in the last hour
    const hourlyRequests = this.requestHistory.filter(
      r => r.type === type && r.timestamp > hourAgo
    );

    // Find oldest request in the last day
    const dailyRequests = this.requestHistory.filter(
      r => r.type === type && r.timestamp > dayAgo
    );

    const hourlyReset = hourlyRequests.length > 0
      ? (hourlyRequests[0].timestamp + 3600000) - now
      : 0;

    const dailyReset = dailyRequests.length > 0
      ? (dailyRequests[0].timestamp + 86400000) - now
      : 0;

    return {
      hourly: Math.max(0, hourlyReset),
      daily: Math.max(0, dailyReset)
    };
  }

  /**
   * Get current usage statistics
   */
  getUsageStats(): {
    profiles: { hourly: number; daily: number; hourlyLimit: number; dailyLimit: number };
    companies: { hourly: number; daily: number; hourlyLimit: number; dailyLimit: number };
  } {
    this.cleanOldRecords();

    return {
      profiles: {
        hourly: this.getHourlyCount('profile'),
        daily: this.getDailyCount('profile'),
        hourlyLimit: this.config.profilesPerHour,
        dailyLimit: this.config.profilesPerDay
      },
      companies: {
        hourly: this.getHourlyCount('company'),
        daily: this.getDailyCount('company'),
        hourlyLimit: this.config.companiesPerHour,
        dailyLimit: this.config.companiesPerDay
      }
    };
  }

  /**
   * Reset all rate limiting
   */
  reset(): void {
    this.requestHistory = [];
    this.lastRequestTime = 0;
    this.consecutiveErrors = 0;
    this.saveRequestHistory();
    logger.info('LinkedIn rate limiter reset');
  }

  /**
   * Initialize SQLite database for persistence
   */
  private initializeDatabase(): void {
    try {
      const dbPath = path.join(app.getPath('userData'), 'linkedin-rate-limit.db');
      this.db = new Database(dbPath);

      // Create table if it doesn't exist
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS request_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp INTEGER NOT NULL,
          request_type TEXT NOT NULL,
          success INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_timestamp ON request_history(timestamp);
        CREATE INDEX IF NOT EXISTS idx_request_type ON request_history(request_type);
      `);

      // Clean up old records (older than 24 hours)
      const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
      const cleanupStmt = this.db.prepare('DELETE FROM request_history WHERE timestamp < ?');
      cleanupStmt.run(oneDayAgo);

      logger.info('LinkedIn rate limiter database initialized', { dbPath });
    } catch (error) {
      logger.error('Failed to initialize rate limiter database', { error });
      // Continue without persistence rather than failing
      this.db = null;
    }
  }

  /**
   * Load request history from SQLite
   */
  private loadRequestHistory(): void {
    if (!this.db) {
      this.requestHistory = [];
      return;
    }

    try {
      // Load only recent history (last 24 hours)
      const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
      const stmt = this.db.prepare(`
        SELECT timestamp, request_type, success
        FROM request_history
        WHERE timestamp > ?
        ORDER BY timestamp DESC
        LIMIT 1000
      `);

      const rows = stmt.all(oneDayAgo) as any[];
      this.requestHistory = rows.map(row => ({
        type: row.request_type as 'profile' | 'company',
        timestamp: row.timestamp
      }));

      logger.info('Loaded request history from database', {
        recordCount: this.requestHistory.length
      });
    } catch (error) {
      logger.error('Failed to load request history', { error });
      this.requestHistory = [];
    }
  }

  /**
   * Save request record to SQLite
   */
  private saveRequestHistory(): void {
    if (!this.db || this.requestHistory.length === 0) return;

    try {
      const stmt = this.db.prepare(`
        INSERT OR IGNORE INTO request_history (timestamp, request_type, success)
        VALUES (?, ?, ?)
      `);

      // Save only the most recent request
      const latestRequest = this.requestHistory[this.requestHistory.length - 1];
      stmt.run(
        latestRequest.timestamp,
        latestRequest.type,
        1 // Success by default
      );
    } catch (error) {
      logger.error('Failed to save request history', { error });
    }
  }

  /**
   * Update rate limit configuration
   */
  updateConfig(newConfig: Partial<RateLimitConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('LinkedIn rate limiter configuration updated', this.config);
  }
}
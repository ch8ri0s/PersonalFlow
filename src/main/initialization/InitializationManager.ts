// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * InitializationManager - Robust phased initialization system for PersonalFlow
 *
 * Phases:
 * 1. CRITICAL (blocking) - Database must initialize or app fails
 * 2. INTEGRATION (non-blocking) - OAuth/3rd party services, app continues if they fail
 * 3. OPTIONAL (non-blocking) - Nice-to-have services
 *
 * Note: max-lines disabled - File length increased due to helper method extraction
 * for complexity reduction. All methods now have complexity ≤ 6 (previously 14).
 */

import { app, dialog } from 'electron';
import { MainDatabaseService } from '../db/MainDatabaseService';
import { SecureConfigService } from '../../services/kg/SecureConfigService';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import keychain from '../../utils/keychain';

export enum InitializationPhase {
  CRITICAL = 'CRITICAL',
  INTEGRATION = 'INTEGRATION',
  OPTIONAL = 'OPTIONAL',
}

export enum ServiceStatus {
  PENDING = 'PENDING',
  INITIALIZING = 'INITIALIZING',
  READY = 'READY',
  FAILED = 'FAILED',
  DEGRADED = 'DEGRADED',
}

export interface ServiceHealth {
  name: string;
  phase: InitializationPhase;
  status: ServiceStatus;
  error?: Error;
  metadata?: Record<string, any>;
  startTime?: number;
  endTime?: number;
  duration?: number;
}

export interface InitializationResult {
  success: boolean;
  services: Map<string, ServiceHealth>;
  criticalFailures: ServiceHealth[];
  integrationFailures: ServiceHealth[];
  warnings: string[];
}

export interface OAuthTokenStatus {
  hasValidToken: boolean;
  expiry?: Date;
  userEmail?: string;
  profileId?: string;
  scopes?: string[];
  error?: string;
}

export class InitializationManager {
  private static instance: InitializationManager;
  private serviceHealth: Map<string, ServiceHealth> = new Map();
  private db: MainDatabaseService | null = null;
  private secureConfig: SecureConfigService | null = null;

  private constructor() {}

  public static getInstance(): InitializationManager {
    if (!InitializationManager.instance) {
      InitializationManager.instance = new InitializationManager();
    }
    return InitializationManager.instance;
  }

  /**
   * Main initialization orchestrator (runs all phases sequentially).
   * Kept for backward compatibility and tests.
   */
  public async initialize(): Promise<InitializationResult> {
    logger.info('🚀 Starting PersonalFLOW initialization sequence...');

    // Phase 1: Critical Services (BLOCKING)
    const criticalResult = await this.initializeCriticalServices();
    if (!criticalResult.success) {
      await this.handleCriticalFailure(criticalResult);
      // App will exit, but return result for testing
      return this.buildInitializationResult();
    }

    // Phase 2+3: Deferred non-critical services
    await this.initializeDeferredServices();

    return this.buildInitializationResult();
  }

  /**
   * Initialize only critical services (DB + SecureConfig).
   * Returns immediately so the caller can register early IPC handlers
   * and start service initialization in parallel with deferred phases.
   */
  public async initializeCriticalOnly(): Promise<InitializationResult> {
    logger.info('🚀 Starting critical-only initialization...');

    const criticalResult = await this.initializeCriticalServices();
    if (!criticalResult.success) {
      await this.handleCriticalFailure(criticalResult);
      return this.buildInitializationResult();
    }

    return this.buildInitializationResult();
  }

  /**
   * Initialize non-critical services (integration + optional).
   * Designed to run concurrently with serviceManager initialization.
   */
  public async initializeDeferredServices(): Promise<void> {
    // Phase 2: Integration Services (NON-BLOCKING)
    const integrationResult = await this.initializeIntegrationServices();
    if (!integrationResult.success) {
      logger.warn(
        '⚠️  Some integration services failed to initialize. Running in degraded mode.'
      );
    }

    // Phase 3: Optional Services (NON-BLOCKING)
    await this.initializeOptionalServices();

    // Log final status
    this.logInitializationSummary();
  }

  /**
   * Phase 1: Critical Services - MUST succeed or app fails
   */
  private async initializeCriticalServices(): Promise<{
    success: boolean;
    errors: Error[];
  }> {
    logger.info('📦 Phase 1: Initializing CRITICAL services...');
    const errors: Error[] = [];

    // 1. Initialize Database Service (MOST CRITICAL)
    const dbResult = await this.initializeDatabase();
    if (!dbResult.success) {
      errors.push(...dbResult.errors);
    }

    // 2. Initialize Secure Configuration Service (CRITICAL for OAuth)
    const configResult = await this.initializeSecureConfig();
    if (!configResult.success) {
      errors.push(...configResult.errors);
    }

    return { success: errors.length === 0, errors };
  }

  /**
   * Initialize Database Service with health tracking
   */
  private async initializeDatabase(): Promise<{
    success: boolean;
    errors: Error[];
  }> {
    const dbHealth = this.createServiceHealth(
      'DatabaseService',
      InitializationPhase.CRITICAL
    );

    try {
      dbHealth.status = ServiceStatus.INITIALIZING;
      dbHealth.startTime = Date.now();

      // Use canonical database path from appSetup
      const dbPath = paths.dbPath;
      logger.info(`Initializing database at: ${dbPath}`);

      // Check single instance lock (PRODUCTION ONLY)
      await this.checkSingleInstanceLockIfProduction(dbPath);

      // Initialize database
      this.db = new MainDatabaseService(dbPath);
      await this.db.initialize();

      // Verify database is accessible with integrity check
      const testResult = await this.verifyDatabaseConnection();
      if (!testResult.success) {
        throw new Error(`Database verification failed: ${testResult.error}`);
      }

      // Update service health with success metrics
      this.updateServiceHealth(dbHealth, ServiceStatus.READY, {
        path: dbPath,
        tables: testResult.tables || [],
        integrityCheck: testResult.integrityOk ? 'passed' : 'failed',
      });

      logger.info(
        `✅ Database initialized successfully in ${dbHealth.duration}ms`
      );

      return { success: true, errors: [] };
    } catch (error) {
      this.updateServiceHealth(
        dbHealth,
        ServiceStatus.FAILED,
        null,
        error as Error
      );
      logger.error(`❌ Database initialization failed: ${error}`);
      return { success: false, errors: [error as Error] };
    } finally {
      this.serviceHealth.set('DatabaseService', dbHealth);
    }
  }

  /**
   * Initialize Secure Configuration Service with health tracking
   */
  private async initializeSecureConfig(): Promise<{
    success: boolean;
    errors: Error[];
  }> {
    const configHealth = this.createServiceHealth(
      'SecureConfigService',
      InitializationPhase.CRITICAL
    );

    try {
      configHealth.status = ServiceStatus.INITIALIZING;
      configHealth.startTime = Date.now();

      this.secureConfig = new SecureConfigService(this.db as any);
      await this.secureConfig.initialize();

      // Verify keychain access
      const keychainTest = await this.verifyKeychainAccess();
      if (!keychainTest.success) {
        throw new Error(`Keychain access failed: ${keychainTest.error}`);
      }

      // Update service health with success metrics
      this.updateServiceHealth(configHealth, ServiceStatus.READY, {
        keychainAccessible: true,
        encryptionEnabled: keychainTest.encryptionAvailable || false,
      });

      logger.info(
        `✅ SecureConfigService initialized successfully in ${configHealth.duration}ms`
      );

      return { success: true, errors: [] };
    } catch (error) {
      this.updateServiceHealth(
        configHealth,
        ServiceStatus.FAILED,
        null,
        error as Error
      );
      logger.error(`❌ SecureConfigService initialization failed: ${error}`);
      return { success: false, errors: [error as Error] };
    } finally {
      this.serviceHealth.set('SecureConfigService', configHealth);
    }
  }

  /**
   * Check single instance lock in production mode only
   */
  private async checkSingleInstanceLockIfProduction(
    dbPath: string
  ): Promise<void> {
    const isDev =
      process.env.NODE_ENV === 'development' ||
      process.env.ELECTRON_DEV === 'true';

    if (isDev) {
      logger.info('Single instance lock skipped (development mode)');
      return;
    }

    const lockResult = await this.checkSingleInstanceLock(dbPath);
    if (!lockResult.success) {
      throw new Error(
        lockResult.error || 'Database is locked by another instance'
      );
    }

    logger.info('Single instance lock acquired');
  }

  /**
   * Update service health with status, metadata, and optional error
   */
  private updateServiceHealth(
    health: ServiceHealth,
    status: ServiceStatus,
    metadata: Record<string, any> | null,
    error?: Error
  ): void {
    health.status = status;
    health.endTime = Date.now();
    health.duration = health.endTime - (health.startTime || 0);

    if (metadata) {
      health.metadata = metadata;
    }

    if (error) {
      health.error = error;
    }
  }

  /**
   * Phase 2: Integration Services - App continues even if they fail
   */
  private async initializeIntegrationServices(): Promise<{
    success: boolean;
    errors: Error[];
  }> {
    logger.info('🔌 Phase 2: Initializing INTEGRATION services...');
    const errors: Error[] = [];

    // Initialize all integration services in parallel
    const integrationTasks = [this.initializeGmailService()];

    const results = await Promise.allSettled(integrationTasks);

    results.forEach((result) => {
      if (result.status === 'rejected') {
        errors.push(result.reason);
      }
    });

    return { success: errors.length === 0, errors };
  }

  /**
   * Initialize Gmail Service with token validation
   */
  private async initializeGmailService(): Promise<void> {
    const health = this.createServiceHealth(
      'GmailService',
      InitializationPhase.INTEGRATION
    );

    try {
      health.status = ServiceStatus.INITIALIZING;
      health.startTime = Date.now();

      if (!this.db || !this.secureConfig) {
        throw new Error('Required dependencies not initialized');
      }

      // Note: GmailService initialization just checks for tokens
      // Actual Gmail service instance creation is handled by serviceManager

      // Check for existing OAuth tokens
      const tokenStatus = await this.validateOAuthTokens('gmail');

      if (tokenStatus.hasValidToken) {
        health.status = ServiceStatus.READY;
        health.metadata = {
          tokenPresent: true,
          tokenExpiry: tokenStatus.expiry?.toISOString(),
          userEmail: tokenStatus.userEmail || 'unknown',
          scopes: tokenStatus.scopes || [],
        };
        logger.info(
          `✅ GmailService ready with valid token for ${tokenStatus.userEmail}`
        );
      } else {
        health.status = ServiceStatus.DEGRADED;
        health.metadata = {
          tokenPresent: false,
          requiresAuthentication: true,
          lastError: tokenStatus.error,
        };
        logger.warn(
          '⚠️  GmailService running in degraded mode - authentication required'
        );
      }

      health.endTime = Date.now();
      health.duration = health.endTime - health.startTime;
    } catch (error) {
      health.status = ServiceStatus.FAILED;
      health.error = error as Error;
      health.endTime = Date.now();
      health.duration = health.endTime - (health.startTime || 0);
      logger.error(`❌ GmailService initialization failed: ${error}`);
      throw error;
    } finally {
      this.serviceHealth.set('GmailService', health);
    }
  }

  /**
   * Phase 3: Optional Services
   */
  private async initializeOptionalServices(): Promise<void> {
    logger.info('🎨 Phase 3: Initializing OPTIONAL services...');
    // Add optional services here (analytics, telemetry, etc.)
  }

  /**
   * Validate OAuth tokens and verify DB/keychain consistency
   */
  private async validateOAuthTokens(
    service: string
  ): Promise<OAuthTokenStatus> {
    try {
      if (!this.secureConfig || !this.db) {
        return { hasValidToken: false, error: 'Dependencies not initialized' };
      }

      // Get active integration from database
      const integration = await this.getActiveIntegration(service);
      if (!integration) {
        return {
          hasValidToken: false,
          error: 'No active integration in database',
        };
      }

      // Get token from keychain
      const tokenData = await this.getTokenFromKeychain(
        service,
        integration.id
      );
      if (!tokenData) {
        return { hasValidToken: false, error: 'Token missing from keychain' };
      }

      // Validate token data and expiry
      return this.validateTokenData(tokenData, integration, service);
    } catch (error) {
      logger.error(
        `Error validating OAuth tokens for ${service}:`,
        error as Error
      );
      return { hasValidToken: false, error: (error as Error).message };
    }
  }

  /**
   * Get active integration from database
   */
  private async getActiveIntegration(service: string): Promise<any> {
    const query = `
      SELECT
        id,
        json_extract(properties, '$.user_email') as user_email,
        json_extract(properties, '$.user_id') as profile_id,
        json_extract(properties, '$.provider') as provider,
        json_extract(properties, '$.status') as status
      FROM entities
      WHERE type = 'Integration'
        AND json_extract(properties, '$.provider') = ?
        AND json_extract(properties, '$.status') = 'connected'
        AND is_current = 1
      ORDER BY created_at DESC
      LIMIT 1
    `;

    return this.db!.db.prepare(query).get(service);
  }

  /**
   * Get token from keychain and parse it
   */
  private async getTokenFromKeychain(
    service: string,
    integrationId: string
  ): Promise<any> {
    const keychainService = `personalflow-${service}-oauth`;
    const keychainAccount = integrationId;
    const tokenString = await keychain.getPassword(
      keychainService,
      keychainAccount
    );

    if (!tokenString) {
      logger.warn(
        `Token exists in database but not in keychain for ${service} (integration: ${integrationId.substring(0, 8)}...)`
      );
      return null;
    }

    try {
      const tokenData = JSON.parse(tokenString);

      if (!tokenData?.access_token) {
        logger.warn(`Token in keychain is missing access_token for ${service}`);
        return null;
      }

      return tokenData;
    } catch (error) {
      logger.error(
        `Failed to parse token from keychain for ${service}:`,
        error as Error
      );
      return null;
    }
  }

  /**
   * Validate token data and check expiry
   */
  private validateTokenData(
    tokenData: any,
    integration: any,
    service: string
  ): OAuthTokenStatus {
    // Create token signature (hash) for logging - NEVER log actual tokens
    const crypto = require('crypto');
    const tokenSignature = crypto
      .createHash('sha256')
      .update(tokenData.access_token)
      .digest('hex')
      .substring(0, 12);

    // Check token expiry
    if (!tokenData.expires_at) {
      logger.warn(
        `Token has no expiry for ${service} (signature: ${tokenSignature})`
      );
      return { hasValidToken: false, error: 'Token has no expiry information' };
    }

    const expiry = new Date(tokenData.expires_at);
    const isExpired = expiry < new Date();

    if (isExpired) {
      logger.info(
        `Token expired for ${service} (signature: ${tokenSignature})`
      );
      return { hasValidToken: false, error: 'Token expired', expiry };
    }

    // Token is valid - log signature only
    logger.info(`✓ Valid token found for ${service}`, {
      signature: tokenSignature,
      userEmail: integration.user_email,
      expiresAt: expiry.toISOString(),
      scopes: tokenData.scope?.split(' ').length || 0,
    });

    return {
      hasValidToken: true,
      expiry,
      userEmail: integration.user_email,
      profileId: integration.profile_id,
      scopes: tokenData.scope?.split(' '),
    };
  }

  /**
   * Check for single instance lock to prevent database corruption
   */
  private async checkSingleInstanceLock(_dbPath: string): Promise<{
    success: boolean;
    error?: string;
  }> {
    try {
      // Try to acquire single instance lock
      const gotLock = app.requestSingleInstanceLock();

      if (!gotLock) {
        return {
          success: false,
          error: 'Another instance of PersonalFLOW is already running',
        };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Verify database connection and structure with integrity check
   */
  private async verifyDatabaseConnection(): Promise<{
    success: boolean;
    error?: string;
    tables?: string[];
    integrityOk?: boolean;
  }> {
    try {
      if (!this.db) {
        return { success: false, error: 'Database not initialized' };
      }

      // Run integrity check
      const integrityResult = this.db!.db.pragma('integrity_check', {
        simple: true,
      });
      const integrityOk = integrityResult === 'ok';

      if (!integrityOk) {
        return {
          success: false,
          error: `Database integrity check failed: ${integrityResult}`,
          integrityOk: false,
        };
      }

      // Test basic query
      const result = this.db!.db.prepare('SELECT 1 as test').get() as any;
      if (!result || result.test !== 1) {
        return { success: false, error: 'Database query test failed' };
      }

      // Get list of tables
      const tables = this.db!.db.prepare(
        `
        SELECT name FROM sqlite_master
        WHERE type='table'
        ORDER BY name
      `
      )
        .all()
        .map((row: any) => row.name);

      // Verify critical tables exist
      const requiredTables = ['entities', 'relations', 'observations'];
      const missingTables = requiredTables.filter((t) => !tables.includes(t));

      if (missingTables.length > 0) {
        return {
          success: false,
          error: `Missing required tables: ${missingTables.join(', ')}`,
          tables,
        };
      }

      return { success: true, tables, integrityOk: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Verify keychain/secure storage access
   */
  private async verifyKeychainAccess(): Promise<{
    success: boolean;
    error?: string;
    encryptionAvailable?: boolean;
  }> {
    try {
      if (!this.secureConfig) {
        return { success: false, error: 'SecureConfigService not initialized' };
      }

      // Check if encryption is available (will throw if not available due to security fix)
      const encryptionAvailable = this.secureConfig.isEncryptionAvailable();

      if (!encryptionAvailable) {
        return {
          success: false,
          error: 'System encryption not available - required for PersonalFLOW',
        };
      }

      return { success: true, encryptionAvailable: true };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Handle critical service failures
   */
  private async handleCriticalFailure(result: {
    errors: Error[];
  }): Promise<void> {
    const errorMessages = result.errors.map((e) => e.message).join('\n');

    logger.error('💀 CRITICAL SERVICES FAILED TO INITIALIZE');
    logger.error(`Errors:\n${errorMessages}`);

    // Show user-friendly error dialog
    dialog.showErrorBox(
      'PersonalFLOW Failed to Start',
      `Critical services could not be initialized:\n\n${errorMessages}\n\nThe application will now exit.`
    );

    // Give time for logging to complete
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Exit application
    app.exit(1);
  }

  /**
   * Log initialization summary
   */
  private logInitializationSummary(): void {
    logger.info('='.repeat(80));
    logger.info('INITIALIZATION SUMMARY');
    logger.info('='.repeat(80));

    const criticalServices: ServiceHealth[] = [];
    const integrationServices: ServiceHealth[] = [];
    const optionalServices: ServiceHealth[] = [];

    this.serviceHealth.forEach((health) => {
      switch (health.phase) {
        case InitializationPhase.CRITICAL:
          criticalServices.push(health);
          break;
        case InitializationPhase.INTEGRATION:
          integrationServices.push(health);
          break;
        case InitializationPhase.OPTIONAL:
          optionalServices.push(health);
          break;
      }
    });

    // Log Critical Services
    logger.info('CRITICAL Services:');
    criticalServices.forEach((s) => {
      const icon = s.status === ServiceStatus.READY ? '✅' : '❌';
      logger.info(`  ${icon} ${s.name}: ${s.status} (${s.duration}ms)`);
      if (s.metadata) {
        Object.entries(s.metadata).forEach(([key, value]) => {
          // Don't log sensitive data
          if (key !== 'token' && key !== 'secret' && key !== 'password') {
            logger.info(`     - ${key}: ${JSON.stringify(value)}`);
          }
        });
      }
    });

    // Log Integration Services
    logger.info('\nINTEGRATION Services:');
    integrationServices.forEach((s) => {
      const icon =
        s.status === ServiceStatus.READY
          ? '✅'
          : s.status === ServiceStatus.DEGRADED
            ? '⚠️'
            : '❌';
      logger.info(`  ${icon} ${s.name}: ${s.status} (${s.duration}ms)`);
      if (s.metadata) {
        Object.entries(s.metadata).forEach(([key, value]) => {
          // Don't log sensitive data
          if (key !== 'token' && key !== 'secret' && key !== 'password') {
            logger.info(`     - ${key}: ${JSON.stringify(value)}`);
          }
        });
      }
    });

    // Log Optional Services
    if (optionalServices.length > 0) {
      logger.info('\nOPTIONAL Services:');
      optionalServices.forEach((s) => {
        const icon = s.status === ServiceStatus.READY ? '✅' : '⚠️';
        logger.info(`  ${icon} ${s.name}: ${s.status} (${s.duration}ms)`);
      });
    }

    // Overall status
    const totalServices = this.serviceHealth.size;
    const readyServices = Array.from(this.serviceHealth.values()).filter(
      (s) => s.status === ServiceStatus.READY
    ).length;
    const degradedServices = Array.from(this.serviceHealth.values()).filter(
      (s) => s.status === ServiceStatus.DEGRADED
    ).length;
    const failedServices = Array.from(this.serviceHealth.values()).filter(
      (s) => s.status === ServiceStatus.FAILED
    ).length;

    logger.info('\n' + '='.repeat(80));
    logger.info(`Total Services: ${totalServices}`);
    logger.info(
      `Ready: ${readyServices} | Degraded: ${degradedServices} | Failed: ${failedServices}`
    );

    if (failedServices === 0 && degradedServices === 0) {
      logger.info('🎉 All services initialized successfully!');
    } else if (failedServices === 0) {
      logger.info('⚠️  Application running with degraded services');
    } else {
      logger.error('❌ Some services failed to initialize');
    }
    logger.info('='.repeat(80));
  }

  /**
   * Build initialization result
   */
  private buildInitializationResult(): InitializationResult {
    const criticalFailures = Array.from(this.serviceHealth.values()).filter(
      (s) =>
        s.phase === InitializationPhase.CRITICAL &&
        s.status === ServiceStatus.FAILED
    );

    const integrationFailures = Array.from(this.serviceHealth.values()).filter(
      (s) =>
        s.phase === InitializationPhase.INTEGRATION &&
        s.status === ServiceStatus.FAILED
    );

    const warnings: string[] = [];

    this.serviceHealth.forEach((health) => {
      if (health.status === ServiceStatus.DEGRADED) {
        warnings.push(`${health.name} is running in degraded mode`);
      }
    });

    return {
      success: criticalFailures.length === 0,
      services: this.serviceHealth,
      criticalFailures,
      integrationFailures,
      warnings,
    };
  }

  /**
   * Create service health entry
   */
  private createServiceHealth(
    name: string,
    phase: InitializationPhase
  ): ServiceHealth {
    return {
      name,
      phase,
      status: ServiceStatus.PENDING,
    };
  }

  /**
   * Get service health status
   */
  public getServiceHealth(serviceName: string): ServiceHealth | undefined {
    return this.serviceHealth.get(serviceName);
  }

  /**
   * Get all service health statuses
   */
  public getAllServiceHealth(): Map<string, ServiceHealth> {
    return new Map(this.serviceHealth);
  }

  /**
   * Check if a specific service is ready
   */
  public isServiceReady(serviceName: string): boolean {
    const health = this.serviceHealth.get(serviceName);
    return health?.status === ServiceStatus.READY;
  }

  /**
   * Check if all critical services are ready
   */
  public areCriticalServicesReady(): boolean {
    const criticalServices = Array.from(this.serviceHealth.values()).filter(
      (s) => s.phase === InitializationPhase.CRITICAL
    );

    return criticalServices.every((s) => s.status === ServiceStatus.READY);
  }

  /**
   * Get database instance
   */
  public getDatabase(): MainDatabaseService | null {
    return this.db;
  }

  /**
   * Get secure config instance
   */
  public getSecureConfig(): SecureConfigService | null {
    return this.secureConfig;
  }
}

export default InitializationManager;

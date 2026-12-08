// SPDX-License-Identifier: EUPL-1.2
/**
 * InitializationManager - Robust phased initialization system for PersonalFlow
 *
 * Phases:
 * 1. CRITICAL (blocking) - Database must initialize or app fails
 * 2. INTEGRATION (non-blocking) - Plugin services (Gmail, LinkedIn, Apple Contacts)
 * 3. OPTIONAL (non-blocking) - Nice-to-have services
 *
 * Plugin health is registered after plugins load via `registerPluginHealth()`.
 */

import { app, dialog } from 'electron';
import { MainDatabaseService } from '../db/MainDatabaseService';
import { SecureConfigService } from '../../services/kg/SecureConfigService';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import type { PluginRegistry } from '../../plugins/core/PluginRegistry';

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

export class InitializationManager {
  private static instance: InitializationManager;
  private readonly serviceHealth: Map<string, ServiceHealth> = new Map();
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
   * Initialize non-critical services (optional only).
   * Plugin health (Gmail, LinkedIn, Apple Contacts) is registered separately
   * via `registerPluginHealth()` after plugins load in serviceManager.
   */
  public async initializeDeferredServices(): Promise<void> {
    // Phase 3: Optional Services (NON-BLOCKING)
    await this.initializeOptionalServices();
  }

  /**
   * Register health status for all loaded plugins.
   * Called after serviceManager completes plugin loading, so each plugin's
   * `healthCheck()` reflects actual runtime state.
   */
  public async registerPluginHealth(
    pluginRegistry: PluginRegistry | null
  ): Promise<void> {
    if (!pluginRegistry) {
      logger.warn('No plugin registry available — skipping plugin health');
      this.logInitializationSummary();
      return;
    }

    // AD-31: hidden sources are not part of this release — no health row.
    const plugins = pluginRegistry
      .listPlugins()
      .filter(({ status }) => status !== 'hidden');

    const healthChecks = plugins.map(async ({ name, status }) => {
      const health = this.createServiceHealth(
        name,
        InitializationPhase.INTEGRATION
      );
      health.startTime = Date.now();

      if (status === 'disabled') {
        this.updateServiceHealth(health, ServiceStatus.DEGRADED, {
          pluginStatus: 'disabled',
        });
        this.serviceHealth.set(name, health);
        return;
      }

      if (status === 'error') {
        this.updateServiceHealth(
          health,
          ServiceStatus.FAILED,
          { pluginStatus: 'error' },
          new Error(`Plugin "${name}" failed to load`)
        );
        this.serviceHealth.set(name, health);
        return;
      }

      if (status !== 'loaded') {
        this.updateServiceHealth(health, ServiceStatus.FAILED, {
          pluginStatus: status,
        });
        this.serviceHealth.set(name, health);
        return;
      }

      // Plugin loaded — run its health check
      try {
        const entry = pluginRegistry.getPlugin(name);
        const result = await entry!.plugin.healthCheck();

        if (result.ok) {
          this.updateServiceHealth(health, ServiceStatus.READY, {
            pluginStatus: 'loaded',
            message: result.message,
          });
        } else {
          this.updateServiceHealth(health, ServiceStatus.DEGRADED, {
            pluginStatus: 'loaded',
            message: result.message,
          });
        }
      } catch (error) {
        this.updateServiceHealth(
          health,
          ServiceStatus.DEGRADED,
          { pluginStatus: 'loaded' },
          error as Error
        );
      }

      this.serviceHealth.set(name, health);
    });

    await Promise.allSettled(healthChecks);

    // Now that all health is registered, log the summary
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
   * Phase 3: Optional Services
   */
  private async initializeOptionalServices(): Promise<void> {
    logger.info('🎨 Phase 3: Initializing OPTIONAL services...');
    // Add optional services here (analytics, telemetry, etc.)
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
      // Hoist to a local: MainDatabaseService implements IDatabaseAccess, so its
      // canonical get()/all() are reached through it (and a local keeps the value
      // narrowed across the awaits + avoids Sonar S2259 on the class field).
      const db = this.db;

      // Run integrity check. `PRAGMA quick_check` returns a result set
      // ([{ quick_check: 'ok' }] when healthy; one row per problem otherwise).
      // quick_check skips index-content verification, so unlike the previous
      // full integrity_check its cost does not grow with database size — this
      // runs in the blocking critical phase of EVERY startup, with the window
      // already visible, so an O(whole-database) scan here froze launch on
      // large databases. Structural corruption is still detected.
      const integrityRow = (await db.get('PRAGMA quick_check')) as
        { quick_check?: string } | undefined;
      const integrityResult = integrityRow?.quick_check ?? 'unknown';
      const integrityOk = integrityResult === 'ok';

      if (!integrityOk) {
        return {
          success: false,
          error: `Database integrity check failed: ${integrityResult}`,
          integrityOk: false,
        };
      }

      // Test basic query
      const result = (await db.get('SELECT 1 as test')) as
        { test?: number } | undefined;
      if (!result || result.test !== 1) {
        return { success: false, error: 'Database query test failed' };
      }

      // Get list of tables
      const tableRows = (await db.all(
        `
        SELECT name FROM sqlite_master
        WHERE type='table'
        ORDER BY name
      `
      )) as Array<{ name: string }>;
      const tables = tableRows.map((row) => row.name);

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

  private static readonly SENSITIVE_KEYS = new Set([
    'token',
    'secret',
    'password',
  ]);

  private static statusIcon(status: ServiceStatus): string {
    if (status === ServiceStatus.READY) return '✅';
    if (status === ServiceStatus.DEGRADED) return '⚠️';
    return '❌';
  }

  private logServiceGroup(label: string, services: ServiceHealth[]): void {
    if (services.length === 0) return;
    logger.info(`\n${label} Services:`);
    for (const s of services) {
      logger.info(
        `  ${InitializationManager.statusIcon(s.status)} ${s.name}: ${s.status} (${s.duration}ms)`
      );
      if (s.metadata) {
        for (const [key, value] of Object.entries(s.metadata)) {
          if (!InitializationManager.SENSITIVE_KEYS.has(key)) {
            logger.info(`     - ${key}: ${JSON.stringify(value)}`);
          }
        }
      }
    }
  }

  /**
   * Log initialization summary
   */
  private logInitializationSummary(): void {
    const separator = '='.repeat(80);
    logger.info(separator);
    logger.info('INITIALIZATION SUMMARY');
    logger.info(separator);

    const grouped = new Map<InitializationPhase, ServiceHealth[]>();
    for (const phase of Object.values(InitializationPhase)) {
      grouped.set(phase, []);
    }
    this.serviceHealth.forEach((h) => grouped.get(h.phase)!.push(h));

    this.logServiceGroup(
      'CRITICAL',
      grouped.get(InitializationPhase.CRITICAL)!
    );
    this.logServiceGroup(
      'INTEGRATION',
      grouped.get(InitializationPhase.INTEGRATION)!
    );
    this.logServiceGroup(
      'OPTIONAL',
      grouped.get(InitializationPhase.OPTIONAL)!
    );

    const all = Array.from(this.serviceHealth.values());
    const ready = all.filter((s) => s.status === ServiceStatus.READY).length;
    const degraded = all.filter(
      (s) => s.status === ServiceStatus.DEGRADED
    ).length;
    const failed = all.filter((s) => s.status === ServiceStatus.FAILED).length;

    logger.info(`\n${separator}`);
    logger.info(`Total Services: ${all.length}`);
    logger.info(`Ready: ${ready} | Degraded: ${degraded} | Failed: ${failed}`);

    if (failed === 0 && degraded === 0) {
      logger.info('🎉 All services initialized successfully!');
    } else if (failed === 0) {
      logger.info('⚠️  Application running with degraded services');
    } else {
      logger.error('❌ Some services failed to initialize');
    }
    logger.info(separator);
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

import { BaseService } from './BaseService';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import { logger } from '../utils/logger';

/**
 * Example service demonstrating BaseService usage
 * Shows how to eliminate initialization code duplication
 * 
 * BEFORE (Old Pattern - ~90% duplicated across 15+ services):
 * ============================================================
 * 
 * async initialize(): Promise<void> {
 *   if (this.initialized) return;
 *   
 *   try {
 *     // Verify database service exists
 *     if (!this.#db) {
 *       throw new Error('Database service not initialized');
 *     }
 * 
 *     // Initialize database if needed and ensure connection
 *     if (!this.#db.isConnected()) {
 *       await this.#db.initialize();
 *       
 *       // Double check connection after initialization
 *       if (!this.#db.isConnected()) {
 *         throw new Error('Database failed to connect after initialization');
 *       }
 *     }
 * 
 *     // Verify we can query the database with retries
 *     let retries = 3;
 *     while (retries > 0) {
 *       try {
 *         await this.#db.dbGet('SELECT 1');
 *         break;
 *       } catch (err) {
 *         const error = err as Error;
 *         retries--;
 *         if (retries === 0) throw error;
 *         await new Promise(resolve => setTimeout(resolve, 100));
 *       }
 *     }
 *       
 *     this.initialized = true;
 *     logger.info('ExampleService initialized successfully');
 *   } catch (err) {
 *     const error = err as Error;
 *     this.initialized = false;
 *     logger.error('Failed to initialize example service:', { error: error.message });
 *     throw error;
 *   }
 * }
 * 
 * AFTER (New Pattern - All common logic in BaseService):
 * =====================================================
 */
export class ExampleService extends BaseService {
  private exampleData: string[] = [];

  constructor(db: DatabaseServiceType) {
    super('ExampleService', db);
  }

  /**
   * Only service-specific initialization needed!
   * BaseService handles all the database connection, retries, logging, etc.
   */
  protected async initializeService(): Promise<void> {
    // Only ExampleService-specific initialization logic here
    this.exampleData = ['example1', 'example2', 'example3'];
    logger.debug('ExampleService specific initialization completed');
  }

  /**
   * Example business method using BaseService error handling
   */
  async getExampleData(): Promise<string[]> {
    return this.withErrorHandling(async () => {
      // BaseService.withErrorHandling automatically:
      // 1. Calls ensureInitialized()
      // 2. Wraps operation in try/catch
      // 3. Logs errors with service context
      // 4. Re-throws with proper error context
      
      if (this.db) {
        // Example database operation
        await this.db.dbGet('SELECT COUNT(*) as count FROM contacts');
      }
      
      return this.exampleData;
    }, 'get example data');
  }

  /**
   * Another example method
   */
  async addExampleData(item: string): Promise<void> {
    return this.withErrorHandling(async () => {
      this.exampleData.push(item);
      logger.info(`Added example data: ${item}`);
    }, 'add example data');
  }
}

/**
 * IMPACT ANALYSIS:
 * ===============
 * 
 * Code Reduction:
 * - Before: ~50 lines of initialization code per service
 * - After: ~5 lines of service-specific initialization code
 * - Savings: ~45 lines per service × 15 services = 675 lines eliminated
 * 
 * Maintenance Benefits:
 * - Bug fixes: 1 location instead of 15+
 * - Feature additions: 1 location instead of 15+
 * - Consistent error handling and logging across all services
 * - Standardized initialization patterns
 * 
 * Services that should be migrated:
 * - ContactService
 * - OrganizationService  
 * - UserService
 * - AIService
 * - SyncService
 * - LinkedInService
 * - PaymentService
 * - ReportingService
 * - ContactEnhancementService
 * - AnalyticsService
 * - GmailService
 * - CompanyTrackingService
 * - TransformersService
 * - AgentManager
 * - KnowledgeGraphService
 */ 
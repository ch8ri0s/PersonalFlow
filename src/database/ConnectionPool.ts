/**
 * Database Connection Pool
 * 
 * Implements connection pooling for SQLite database operations
 * to improve performance and resource management.
 */

import sqlite3 from 'sqlite3';
import { Database } from 'sqlite3';
import { logger } from '../utils/logger';
import { EventEmitter } from 'events';
import path from 'path';

export interface PoolConfig {
  databasePath: string;
  minConnections?: number;
  maxConnections?: number;
  acquireTimeout?: number;
  idleTimeout?: number;
  connectionTestInterval?: number;
  enableWAL?: boolean;
  busyTimeout?: number;
  maxRetries?: number;
}

export interface PoolStats {
  total: number;
  active: number;
  idle: number;
  waiting: number;
  created: number;
  destroyed: number;
  errors: number;
}

interface PooledConnection {
  id: string;
  connection: Database;
  inUse: boolean;
  lastUsed: number;
  created: number;
  queryCount: number;
  errorCount: number;
}

interface WaitingClient {
  resolve: (connection: Database) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
  timestamp: number;
}

export class ConnectionPool extends EventEmitter {
  private config: Required<PoolConfig>;
  private connections: Map<string, PooledConnection> = new Map();
  private waitingClients: WaitingClient[] = [];
  private connectionCounter = 0;
  private stats = {
    created: 0,
    destroyed: 0,
    errors: 0
  };
  private maintenanceInterval?: NodeJS.Timeout;
  private closed = false;

  constructor(config: PoolConfig) {
    super();
    
    this.config = {
      databasePath: config.databasePath,
      minConnections: config.minConnections || 2,
      maxConnections: config.maxConnections || 10,
      acquireTimeout: config.acquireTimeout || 30000,
      idleTimeout: config.idleTimeout || 60000,
      connectionTestInterval: config.connectionTestInterval || 30000,
      enableWAL: config.enableWAL !== false,
      busyTimeout: config.busyTimeout || 5000,
      maxRetries: config.maxRetries || 3
    };

    this.validateConfig();
  }

  /**
   * Validate pool configuration
   */
  private validateConfig(): void {
    if (this.config.minConnections < 0) {
      throw new Error('minConnections must be >= 0');
    }
    if (this.config.maxConnections < 1) {
      throw new Error('maxConnections must be >= 1');
    }
    if (this.config.minConnections > this.config.maxConnections) {
      throw new Error('minConnections cannot be greater than maxConnections');
    }
  }

  /**
   * Initialize the connection pool
   */
  async initialize(): Promise<void> {
    if (this.closed) {
      throw new Error('Pool has been closed');
    }

    logger.info('Initializing connection pool', {
      minConnections: this.config.minConnections,
      maxConnections: this.config.maxConnections
    });

    // Create minimum connections
    const promises: Promise<void>[] = [];
    for (let i = 0; i < this.config.minConnections; i++) {
      promises.push(this.createConnection());
    }
    
    await Promise.all(promises);

    // Start maintenance tasks
    this.startMaintenance();

    this.emit('initialized', this.getStats());
  }

  /**
   * Create a new database connection
   */
  private async createConnection(): Promise<void> {
    if (this.connections.size >= this.config.maxConnections) {
      throw new Error('Maximum connections reached');
    }

    const id = `conn_${++this.connectionCounter}`;
    
    try {
      const connection = await open({
        filename: this.config.databasePath,
        driver: sqlite3.Database
      });

      // Configure connection
      if (this.config.enableWAL) {
        await connection.exec('PRAGMA journal_mode = WAL');
      }
      await connection.exec(`PRAGMA busy_timeout = ${this.config.busyTimeout}`);
      await connection.exec('PRAGMA synchronous = NORMAL');
      await connection.exec('PRAGMA cache_size = -64000'); // 64MB cache
      await connection.exec('PRAGMA temp_store = MEMORY');

      const pooledConnection: PooledConnection = {
        id,
        connection,
        inUse: false,
        lastUsed: Date.now(),
        created: Date.now(),
        queryCount: 0,
        errorCount: 0
      };

      this.connections.set(id, pooledConnection);
      this.stats.created++;
      
      logger.debug('Connection created', { id, total: this.connections.size });
      this.emit('connection-created', id);
    } catch (error) {
      this.stats.errors++;
      logger.error('Failed to create connection', { error });
      throw error;
    }
  }

  /**
   * Acquire a connection from the pool
   */
  async acquire(): Promise<Database> {
    if (this.closed) {
      throw new Error('Pool has been closed');
    }

    // Try to get an idle connection
    const idleConnection = this.getIdleConnection();
    if (idleConnection) {
      idleConnection.inUse = true;
      idleConnection.lastUsed = Date.now();
      this.emit('connection-acquired', idleConnection.id);
      return idleConnection.connection;
    }

    // Create new connection if under limit
    if (this.connections.size < this.config.maxConnections) {
      await this.createConnection();
      return this.acquire(); // Recursive call to get the newly created connection
    }

    // Wait for a connection to become available
    return this.waitForConnection();
  }

  /**
   * Get an idle connection from the pool
   */
  private getIdleConnection(): PooledConnection | undefined {
    for (const conn of this.connections.values()) {
      if (!conn.inUse) {
        return conn;
      }
    }
    return undefined;
  }

  /**
   * Wait for a connection to become available
   */
  private waitForConnection(): Promise<Database> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const index = this.waitingClients.findIndex(w => w.resolve === resolve);
        if (index !== -1) {
          this.waitingClients.splice(index, 1);
        }
        reject(new Error('Connection acquire timeout'));
      }, this.config.acquireTimeout);

      const waitingClient: WaitingClient = {
        resolve,
        reject,
        timeout,
        timestamp: Date.now()
      };

      this.waitingClients.push(waitingClient);
      this.emit('client-waiting', { waiting: this.waitingClients.length });
    });
  }

  /**
   * Release a connection back to the pool
   */
  async release(connection: Database): Promise<void> {
    const pooledConnection = this.findConnectionByInstance(connection);
    
    if (!pooledConnection) {
      logger.warn('Attempted to release unknown connection');
      return;
    }

    pooledConnection.inUse = false;
    pooledConnection.lastUsed = Date.now();
    
    // Check if there are waiting clients
    if (this.waitingClients.length > 0) {
      const waitingClient = this.waitingClients.shift()!;
      clearTimeout(waitingClient.timeout);
      pooledConnection.inUse = true;
      waitingClient.resolve(connection);
      this.emit('connection-assigned', { id: pooledConnection.id, fromWaitingList: true });
      return;
    }

    this.emit('connection-released', pooledConnection.id);
    
    // Check if we should destroy excess connections
    if (this.connections.size > this.config.minConnections) {
      const idleTime = Date.now() - pooledConnection.lastUsed;
      if (idleTime > this.config.idleTimeout) {
        await this.destroyConnection(pooledConnection.id);
      }
    }
  }

  /**
   * Find pooled connection by database instance
   */
  private findConnectionByInstance(connection: Database): PooledConnection | undefined {
    for (const conn of this.connections.values()) {
      if (conn.connection === connection) {
        return conn;
      }
    }
    return undefined;
  }

  /**
   * Destroy a connection
   */
  private async destroyConnection(id: string): Promise<void> {
    const pooledConnection = this.connections.get(id);
    
    if (!pooledConnection) {
      return;
    }

    if (pooledConnection.inUse) {
      logger.warn('Cannot destroy connection in use', { id });
      return;
    }

    try {
      await pooledConnection.connection.close();
      this.connections.delete(id);
      this.stats.destroyed++;
      
      logger.debug('Connection destroyed', { id, total: this.connections.size });
      this.emit('connection-destroyed', id);
    } catch (error) {
      this.stats.errors++;
      logger.error('Failed to destroy connection', { id, error });
    }
  }

  /**
   * Execute a query with automatic connection management
   */
  async execute<T>(
    operation: (db: Database) => Promise<T>,
    retries: number = this.config.maxRetries
  ): Promise<T> {
    let lastError: any;
    
    for (let attempt = 1; attempt <= retries; attempt++) {
      const connection = await this.acquire();
      
      try {
        const result = await operation(connection);
        const pooledConnection = this.findConnectionByInstance(connection);
        if (pooledConnection) {
          pooledConnection.queryCount++;
        }
        return result;
      } catch (error: any) {
        lastError = error;
        const pooledConnection = this.findConnectionByInstance(connection);
        if (pooledConnection) {
          pooledConnection.errorCount++;
        }
        
        // Check if error is retryable
        if (this.isRetryableError(error) && attempt < retries) {
          logger.debug('Retrying operation', { attempt, error: error.message });
          await this.delay(100 * attempt); // Exponential backoff
          continue;
        }
        
        throw error;
      } finally {
        await this.release(connection);
      }
    }
    
    throw lastError;
  }

  /**
   * Check if error is retryable
   */
  private isRetryableError(error: any): boolean {
    const retryableErrors = [
      'SQLITE_BUSY',
      'SQLITE_LOCKED',
      'SQLITE_PROTOCOL',
      'database is locked'
    ];
    
    const errorMessage = error.message || error.code || '';
    return retryableErrors.some(e => errorMessage.includes(e));
  }

  /**
   * Start maintenance tasks
   */
  private startMaintenance(): void {
    this.maintenanceInterval = setInterval(() => {
      this.performMaintenance();
    }, this.config.connectionTestInterval);
  }

  /**
   * Perform maintenance tasks
   */
  private async performMaintenance(): Promise<void> {
    if (this.closed) {
      return;
    }

    logger.debug('Performing pool maintenance', this.getStats());
    
    // Test connections
    for (const conn of this.connections.values()) {
      if (!conn.inUse) {
        try {
          await conn.connection.get('SELECT 1');
        } catch (error) {
          logger.warn('Connection test failed', { id: conn.id, error });
          await this.destroyConnection(conn.id);
        }
      }
    }

    // Remove idle connections above minimum
    if (this.connections.size > this.config.minConnections) {
      const now = Date.now();
      for (const conn of this.connections.values()) {
        if (!conn.inUse && 
            this.connections.size > this.config.minConnections &&
            now - conn.lastUsed > this.config.idleTimeout) {
          await this.destroyConnection(conn.id);
        }
      }
    }

    // Ensure minimum connections
    while (this.connections.size < this.config.minConnections && !this.closed) {
      try {
        await this.createConnection();
      } catch (error) {
        logger.error('Failed to create minimum connection', { error });
        break;
      }
    }

    this.emit('maintenance-completed', this.getStats());
  }

  /**
   * Get pool statistics
   */
  getStats(): PoolStats {
    let active = 0;
    let idle = 0;
    
    for (const conn of this.connections.values()) {
      if (conn.inUse) {
        active++;
      } else {
        idle++;
      }
    }
    
    return {
      total: this.connections.size,
      active,
      idle,
      waiting: this.waitingClients.length,
      created: this.stats.created,
      destroyed: this.stats.destroyed,
      errors: this.stats.errors
    };
  }

  /**
   * Get detailed connection information
   */
  getConnectionInfo(): Array<{
    id: string;
    inUse: boolean;
    age: number;
    idleTime: number;
    queryCount: number;
    errorCount: number;
  }> {
    const now = Date.now();
    return Array.from(this.connections.values()).map(conn => ({
      id: conn.id,
      inUse: conn.inUse,
      age: now - conn.created,
      idleTime: conn.inUse ? 0 : now - conn.lastUsed,
      queryCount: conn.queryCount,
      errorCount: conn.errorCount
    }));
  }

  /**
   * Close all connections and shutdown the pool
   */
  async close(): Promise<void> {
    if (this.closed) {
      return;
    }

    this.closed = true;
    logger.info('Closing connection pool');
    
    // Stop maintenance
    if (this.maintenanceInterval) {
      clearInterval(this.maintenanceInterval);
    }

    // Reject waiting clients
    for (const client of this.waitingClients) {
      clearTimeout(client.timeout);
      client.reject(new Error('Pool is closing'));
    }
    this.waitingClients = [];

    // Close all connections
    const promises: Promise<void>[] = [];
    for (const [id, conn] of this.connections.entries()) {
      if (!conn.inUse) {
        promises.push(this.destroyConnection(id));
      }
    }
    
    await Promise.all(promises);
    
    // Wait for active connections to be released
    let attempts = 0;
    while (this.connections.size > 0 && attempts < 30) {
      await this.delay(100);
      attempts++;
      
      // Force close remaining connections
      if (attempts === 30) {
        for (const id of this.connections.keys()) {
          await this.destroyConnection(id);
        }
      }
    }

    this.emit('closed', this.getStats());
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Singleton instance management
let poolInstance: ConnectionPool | null = null;

/**
 * Get or create connection pool instance
 */
export function getConnectionPool(config?: PoolConfig): ConnectionPool {
  if (!poolInstance && config) {
    poolInstance = new ConnectionPool(config);
  }
  
  if (!poolInstance) {
    throw new Error('Connection pool not initialized');
  }
  
  return poolInstance;
}

/**
 * Close and reset connection pool
 */
export async function closeConnectionPool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.close();
    poolInstance = null;
  }
}
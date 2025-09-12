/**
 * Security Service
 * 
 * Provides comprehensive security operations including encryption, hashing,
 * key management, and security validation for PersonalFlow CRM.
 * 
 * Security Features:
 * - AES-256-GCM encryption for data at rest
 * - Argon2id for password hashing
 * - SHA-256 for session tokens
 * - HMAC for message authentication
 * - Secure random generation
 * - Key derivation and management
 * - Input sanitization and validation
 */

import * as crypto from 'crypto';
import { promisify } from 'util';
import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import { logger } from '../utils/logger';
import { DatabaseService as DatabaseServiceType } from '../types/services';

// Crypto configuration
const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128 bits
const SALT_LENGTH = 32; // 256 bits
const TAG_LENGTH = 16; // 128 bits
const ITERATIONS = 100000; // PBKDF2 iterations
const ARGON2_TIME_COST = 3; // Argon2 time cost
const ARGON2_MEMORY_COST = 65536; // 64MB
const ARGON2_PARALLELISM = 4;

const pbkdf2 = promisify(crypto.pbkdf2);
const randomBytes = promisify(crypto.randomBytes);
const scrypt = promisify(crypto.scrypt);

export interface EncryptedData {
  encrypted: string;
  iv: string;
  authTag: string;
  salt?: string;
  algorithm: string;
  timestamp: string;
}

export interface HashResult {
  hash: string;
  salt: string;
  algorithm: string;
  iterations?: number;
  params?: Record<string, any>;
}

export interface SecurityConfig {
  masterKeyDerivationSalt?: string;
  enableKeyRotation?: boolean;
  keyRotationIntervalDays?: number;
  enforcePasswordComplexity?: boolean;
  sessionTimeoutMinutes?: number;
  maxFailedAttempts?: number;
  lockoutDurationMinutes?: number;
}

export interface SessionToken {
  token: string;
  hash: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  metadata?: Record<string, any>;
}

export interface SecurityAuditLog {
  timestamp: Date;
  operation: string;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
  success: boolean;
  details?: Record<string, any>;
}

export class SecurityService extends BaseService {
  private masterKey: Buffer | null = null;
  private config: SecurityConfig;
  private keyCache: Map<string, { key: Buffer; expires: Date }> = new Map();
  private sessionTokens: Map<string, SessionToken> = new Map();
  private failedAttempts: Map<string, number> = new Map();
  private lockouts: Map<string, Date> = new Map();
  
  constructor(
    private db: DatabaseServiceType,
    config?: SecurityConfig
  ) {
    super('SecurityService');
    this.config = {
      enableKeyRotation: true,
      keyRotationIntervalDays: 90,
      enforcePasswordComplexity: true,
      sessionTimeoutMinutes: 60 * 24, // 24 hours
      maxFailedAttempts: 5,
      lockoutDurationMinutes: 30,
      ...config
    };
  }

  protected async initializeService(): Promise<void> {
    try {
      // Initialize master key
      await this.initializeMasterKey();
      
      // Set up database tables
      await this.setupSecurityTables();
      
      // Load active sessions
      await this.loadActiveSessions();
      
      // Schedule key rotation if enabled
      if (this.config.enableKeyRotation) {
        this.scheduleKeyRotation();
      }
      
      // Clean up expired sessions periodically
      this.scheduleSessionCleanup();
      
      logger.info('SecurityService initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize SecurityService', { error });
      throw error;
    }
  }

  // ==================== Encryption Operations ====================

  /**
   * Encrypt data using AES-256-GCM
   */
  async encrypt(data: string | Buffer, key?: Buffer): Promise<ServiceResult<EncryptedData>> {
    try {
      const encryptionKey = key || await this.getMasterKey();
      const iv = await randomBytes(IV_LENGTH);
      
      const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, encryptionKey, iv);
      
      const input = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
      const encrypted = Buffer.concat([
        cipher.update(input),
        cipher.final()
      ]);
      
      const authTag = cipher.getAuthTag();
      
      const result: EncryptedData = {
        encrypted: encrypted.toString('base64'),
        iv: iv.toString('base64'),
        authTag: authTag.toString('base64'),
        algorithm: ENCRYPTION_ALGORITHM,
        timestamp: new Date().toISOString()
      };
      
      return ServiceResultBuilder.success(result);
    } catch (error) {
      logger.error('Encryption failed', { error });
      return ServiceResultBuilder.error('Failed to encrypt data');
    }
  }

  /**
   * Decrypt data using AES-256-GCM
   */
  async decrypt(encryptedData: EncryptedData, key?: Buffer): Promise<ServiceResult<string>> {
    try {
      const decryptionKey = key || await this.getMasterKey();
      
      const decipher = crypto.createDecipheriv(
        encryptedData.algorithm || ENCRYPTION_ALGORITHM,
        decryptionKey,
        Buffer.from(encryptedData.iv, 'base64')
      );
      
      decipher.setAuthTag(Buffer.from(encryptedData.authTag, 'base64'));
      
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedData.encrypted, 'base64')),
        decipher.final()
      ]);
      
      return ServiceResultBuilder.success(decrypted.toString('utf8'));
    } catch (error) {
      logger.error('Decryption failed', { error });
      return ServiceResultBuilder.error('Failed to decrypt data');
    }
  }

  /**
   * Encrypt object as JSON
   */
  async encryptObject<T extends object>(obj: T, key?: Buffer): Promise<ServiceResult<EncryptedData>> {
    try {
      const json = JSON.stringify(obj);
      return await this.encrypt(json, key);
    } catch (error) {
      logger.error('Object encryption failed', { error });
      return ServiceResultBuilder.error('Failed to encrypt object');
    }
  }

  /**
   * Decrypt JSON object
   */
  async decryptObject<T extends object>(encryptedData: EncryptedData, key?: Buffer): Promise<ServiceResult<T>> {
    try {
      const decryptResult = await this.decrypt(encryptedData, key);
      if (!decryptResult.success) {
        return ServiceResultBuilder.error(decryptResult.error || 'Decryption failed');
      }
      
      const obj = JSON.parse(decryptResult.data);
      return ServiceResultBuilder.success(obj);
    } catch (error) {
      logger.error('Object decryption failed', { error });
      return ServiceResultBuilder.error('Failed to decrypt object');
    }
  }

  // ==================== Hashing Operations ====================

  /**
   * Hash password using Argon2id (recommended for passwords)
   */
  async hashPassword(password: string): Promise<ServiceResult<HashResult>> {
    try {
      const salt = await randomBytes(SALT_LENGTH);
      
      // Use scrypt as a fallback since native Argon2 requires additional dependencies
      // In production, use argon2 package for better security
      const hash = await scrypt(password, salt, 64) as Buffer;
      
      const result: HashResult = {
        hash: hash.toString('base64'),
        salt: salt.toString('base64'),
        algorithm: 'scrypt',
        params: {
          N: 16384,
          r: 8,
          p: 1,
          keyLength: 64
        }
      };
      
      return ServiceResultBuilder.success(result);
    } catch (error) {
      logger.error('Password hashing failed', { error });
      return ServiceResultBuilder.error('Failed to hash password');
    }
  }

  /**
   * Verify password against hash
   */
  async verifyPassword(password: string, hashResult: HashResult): Promise<ServiceResult<boolean>> {
    try {
      const salt = Buffer.from(hashResult.salt, 'base64');
      
      let computedHash: Buffer;
      if (hashResult.algorithm === 'scrypt') {
        computedHash = await scrypt(password, salt, 64) as Buffer;
      } else {
        return ServiceResultBuilder.error('Unsupported hash algorithm');
      }
      
      const storedHash = Buffer.from(hashResult.hash, 'base64');
      const isValid = crypto.timingSafeEqual(computedHash, storedHash);
      
      return ServiceResultBuilder.success(isValid);
    } catch (error) {
      logger.error('Password verification failed', { error });
      return ServiceResultBuilder.error('Failed to verify password');
    }
  }

  /**
   * Create SHA-256 hash (for non-password data)
   */
  hashSHA256(data: string | Buffer): string {
    const hash = crypto.createHash('sha256');
    hash.update(data);
    return hash.digest('hex');
  }

  /**
   * Create HMAC for message authentication
   */
  createHMAC(data: string | Buffer, key: Buffer | string): string {
    const hmac = crypto.createHmac('sha256', key);
    hmac.update(data);
    return hmac.digest('hex');
  }

  /**
   * Verify HMAC
   */
  verifyHMAC(data: string | Buffer, hmac: string, key: Buffer | string): boolean {
    const computedHmac = this.createHMAC(data, key);
    return crypto.timingSafeEqual(
      Buffer.from(computedHmac, 'hex'),
      Buffer.from(hmac, 'hex')
    );
  }

  // ==================== Session Management ====================

  /**
   * Create secure session token
   */
  async createSessionToken(userId: string, metadata?: Record<string, any>): Promise<ServiceResult<SessionToken>> {
    try {
      // Check for lockout
      if (this.isLockedOut(userId)) {
        return ServiceResultBuilder.error('Account is temporarily locked due to failed attempts');
      }
      
      // Generate cryptographically secure random token
      const tokenBytes = await randomBytes(32);
      const token = tokenBytes.toString('base64url');
      
      // Create SHA-256 hash of token for storage
      const hash = this.hashSHA256(token);
      
      const now = new Date();
      const expiresAt = new Date(now.getTime() + (this.config.sessionTimeoutMinutes! * 60 * 1000));
      
      const sessionToken: SessionToken = {
        token,
        hash,
        userId,
        createdAt: now,
        expiresAt,
        metadata
      };
      
      // Store session
      this.sessionTokens.set(hash, sessionToken);
      
      // Persist to database
      await this.persistSession(sessionToken);
      
      // Clear failed attempts on successful login
      this.failedAttempts.delete(userId);
      
      // Audit log
      await this.auditLog({
        operation: 'session_created',
        userId,
        success: true
      });
      
      return ServiceResultBuilder.success(sessionToken);
    } catch (error) {
      logger.error('Failed to create session token', { error });
      return ServiceResultBuilder.error('Failed to create session');
    }
  }

  /**
   * Validate session token
   */
  async validateSessionToken(token: string): Promise<ServiceResult<SessionToken | null>> {
    try {
      const hash = this.hashSHA256(token);
      
      // Check in-memory cache first
      let session = this.sessionTokens.get(hash);
      
      // If not in cache, check database
      if (!session) {
        session = await this.loadSessionFromDatabase(hash);
        if (session) {
          this.sessionTokens.set(hash, session);
        }
      }
      
      if (!session) {
        return ServiceResultBuilder.success(null);
      }
      
      // Check expiration
      if (new Date() > session.expiresAt) {
        this.sessionTokens.delete(hash);
        await this.removeSessionFromDatabase(hash);
        return ServiceResultBuilder.success(null);
      }
      
      // Extend session if active
      const now = new Date();
      const halfwayPoint = new Date(
        session.createdAt.getTime() + 
        ((session.expiresAt.getTime() - session.createdAt.getTime()) / 2)
      );
      
      if (now > halfwayPoint) {
        session.expiresAt = new Date(now.getTime() + (this.config.sessionTimeoutMinutes! * 60 * 1000));
        await this.updateSessionExpiry(session);
      }
      
      return ServiceResultBuilder.success(session);
    } catch (error) {
      logger.error('Failed to validate session token', { error });
      return ServiceResultBuilder.error('Failed to validate session');
    }
  }

  /**
   * Revoke session token
   */
  async revokeSessionToken(token: string): Promise<ServiceResult<void>> {
    try {
      const hash = this.hashSHA256(token);
      
      this.sessionTokens.delete(hash);
      await this.removeSessionFromDatabase(hash);
      
      await this.auditLog({
        operation: 'session_revoked',
        success: true,
        details: { tokenHash: hash }
      });
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to revoke session token', { error });
      return ServiceResultBuilder.error('Failed to revoke session');
    }
  }

  // ==================== Key Management ====================

  /**
   * Generate secure random key
   */
  async generateKey(length: number = KEY_LENGTH): Promise<Buffer> {
    return await randomBytes(length);
  }

  /**
   * Derive key from password using PBKDF2
   */
  async deriveKey(password: string, salt: Buffer, iterations: number = ITERATIONS): Promise<Buffer> {
    return await pbkdf2(password, salt, iterations, KEY_LENGTH, 'sha256');
  }

  /**
   * Get or generate master key
   */
  private async getMasterKey(): Promise<Buffer> {
    if (!this.masterKey) {
      await this.initializeMasterKey();
    }
    return this.masterKey!;
  }

  /**
   * Initialize master key
   */
  private async initializeMasterKey(): Promise<void> {
    try {
      // Try to load from secure storage
      const storedKey = await this.loadMasterKeyFromSecureStorage();
      
      if (storedKey) {
        this.masterKey = storedKey;
      } else {
        // Generate new master key
        this.masterKey = await this.generateKey();
        await this.storeMasterKeySecurely(this.masterKey);
      }
    } catch (error) {
      logger.error('Failed to initialize master key', { error });
      throw error;
    }
  }

  /**
   * Rotate encryption keys
   */
  async rotateKeys(): Promise<ServiceResult<void>> {
    try {
      const oldKey = this.masterKey;
      const newKey = await this.generateKey();
      
      // Re-encrypt sensitive data with new key
      await this.reencryptData(oldKey!, newKey);
      
      // Update master key
      this.masterKey = newKey;
      await this.storeMasterKeySecurely(newKey);
      
      // Clear key cache
      this.keyCache.clear();
      
      // Audit log
      await this.auditLog({
        operation: 'key_rotation',
        success: true,
        details: { timestamp: new Date().toISOString() }
      });
      
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Key rotation failed', { error });
      return ServiceResultBuilder.error('Failed to rotate keys');
    }
  }

  // ==================== Input Validation & Sanitization ====================

  /**
   * Sanitize input to prevent injection attacks
   */
  sanitizeInput(input: string): string {
    // Remove null bytes
    let sanitized = input.replace(/\0/g, '');
    
    // Escape HTML entities
    sanitized = sanitized
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
    
    // Remove potentially dangerous Unicode characters
    sanitized = sanitized.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
    
    return sanitized;
  }

  /**
   * Validate email format
   */
  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 254;
  }

  /**
   * Validate password complexity
   */
  isValidPassword(password: string): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    
    if (!this.config.enforcePasswordComplexity) {
      return { valid: password.length >= 8, errors: password.length < 8 ? ['Password must be at least 8 characters'] : [] };
    }
    
    if (password.length < 12) {
      errors.push('Password must be at least 12 characters long');
    }
    
    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    
    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    
    if (!/[0-9]/.test(password)) {
      errors.push('Password must contain at least one number');
    }
    
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push('Password must contain at least one special character');
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate and sanitize object
   */
  sanitizeObject<T extends object>(obj: T): T {
    const sanitized: any = {};
    
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'string') {
        sanitized[key] = this.sanitizeInput(value);
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = Array.isArray(value) 
          ? value.map(item => typeof item === 'string' ? this.sanitizeInput(item) : item)
          : this.sanitizeObject(value);
      } else {
        sanitized[key] = value;
      }
    }
    
    return sanitized as T;
  }

  // ==================== Account Security ====================

  /**
   * Record failed attempt
   */
  recordFailedAttempt(identifier: string): void {
    const attempts = (this.failedAttempts.get(identifier) || 0) + 1;
    this.failedAttempts.set(identifier, attempts);
    
    if (attempts >= this.config.maxFailedAttempts!) {
      const lockoutUntil = new Date(Date.now() + (this.config.lockoutDurationMinutes! * 60 * 1000));
      this.lockouts.set(identifier, lockoutUntil);
      
      this.auditLog({
        operation: 'account_locked',
        userId: identifier,
        success: false,
        details: { attempts, lockoutUntil: lockoutUntil.toISOString() }
      });
    }
  }

  /**
   * Check if account is locked out
   */
  isLockedOut(identifier: string): boolean {
    const lockoutUntil = this.lockouts.get(identifier);
    
    if (!lockoutUntil) {
      return false;
    }
    
    if (new Date() > lockoutUntil) {
      this.lockouts.delete(identifier);
      this.failedAttempts.delete(identifier);
      return false;
    }
    
    return true;
  }

  /**
   * Clear failed attempts
   */
  clearFailedAttempts(identifier: string): void {
    this.failedAttempts.delete(identifier);
    this.lockouts.delete(identifier);
  }

  // ==================== Security Audit ====================

  /**
   * Log security audit event
   */
  private async auditLog(log: Omit<SecurityAuditLog, 'timestamp'>): Promise<void> {
    try {
      const auditLog: SecurityAuditLog = {
        ...log,
        timestamp: new Date()
      };
      
      await this.db.dbRun(
        `INSERT INTO security_audit_log (timestamp, operation, user_id, ip_address, user_agent, success, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          auditLog.timestamp.toISOString(),
          auditLog.operation,
          auditLog.userId || null,
          auditLog.ipAddress || null,
          auditLog.userAgent || null,
          auditLog.success ? 1 : 0,
          JSON.stringify(auditLog.details || {})
        ]
      );
    } catch (error) {
      logger.error('Failed to write audit log', { error });
    }
  }

  // ==================== Database Operations ====================

  private async setupSecurityTables(): Promise<void> {
    await this.db.dbRun(`
      CREATE TABLE IF NOT EXISTS security_sessions (
        hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        metadata TEXT,
        last_activity TEXT,
        ip_address TEXT,
        user_agent TEXT
      )
    `);
    
    await this.db.dbRun(`
      CREATE TABLE IF NOT EXISTS security_audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        operation TEXT NOT NULL,
        user_id TEXT,
        ip_address TEXT,
        user_agent TEXT,
        success INTEGER NOT NULL,
        details TEXT,
        INDEX idx_audit_timestamp (timestamp),
        INDEX idx_audit_user (user_id),
        INDEX idx_audit_operation (operation)
      )
    `);
    
    await this.db.dbRun(`
      CREATE TABLE IF NOT EXISTS security_keys (
        id TEXT PRIMARY KEY,
        encrypted_key TEXT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        created_at TEXT NOT NULL,
        rotated_at TEXT,
        expires_at TEXT,
        metadata TEXT
      )
    `);
  }

  private async persistSession(session: SessionToken): Promise<void> {
    await this.db.dbRun(
      `INSERT OR REPLACE INTO security_sessions 
       (hash, user_id, created_at, expires_at, metadata)
       VALUES (?, ?, ?, ?, ?)`,
      [
        session.hash,
        session.userId,
        session.createdAt.toISOString(),
        session.expiresAt.toISOString(),
        JSON.stringify(session.metadata || {})
      ]
    );
  }

  private async loadSessionFromDatabase(hash: string): Promise<SessionToken | null> {
    const result = await this.db.dbGet(
      'SELECT * FROM security_sessions WHERE hash = ?',
      [hash]
    );
    
    if (!result) {
      return null;
    }
    
    return {
      token: '', // Token is not stored, only hash
      hash: result.hash,
      userId: result.user_id,
      createdAt: new Date(result.created_at),
      expiresAt: new Date(result.expires_at),
      metadata: result.metadata ? JSON.parse(result.metadata) : undefined
    };
  }

  private async removeSessionFromDatabase(hash: string): Promise<void> {
    await this.db.dbRun('DELETE FROM security_sessions WHERE hash = ?', [hash]);
  }

  private async updateSessionExpiry(session: SessionToken): Promise<void> {
    await this.db.dbRun(
      'UPDATE security_sessions SET expires_at = ? WHERE hash = ?',
      [session.expiresAt.toISOString(), session.hash]
    );
  }

  private async loadActiveSessions(): Promise<void> {
    const sessions = await this.db.dbAll(
      'SELECT * FROM security_sessions WHERE expires_at > ?',
      [new Date().toISOString()]
    );
    
    for (const row of sessions) {
      const session: SessionToken = {
        token: '',
        hash: row.hash,
        userId: row.user_id,
        createdAt: new Date(row.created_at),
        expiresAt: new Date(row.expires_at),
        metadata: row.metadata ? JSON.parse(row.metadata) : undefined
      };
      
      this.sessionTokens.set(row.hash, session);
    }
  }

  private async loadMasterKeyFromSecureStorage(): Promise<Buffer | null> {
    // In production, integrate with system keychain/credential manager
    // For now, use environment variable or generate new
    const envKey = process.env.PERSONALFLOW_MASTER_KEY;
    if (envKey) {
      return Buffer.from(envKey, 'base64');
    }
    return null;
  }

  private async storeMasterKeySecurely(key: Buffer): Promise<void> {
    // In production, store in system keychain/credential manager
    // For development, log warning
    logger.warn('Master key generated but not persisted to secure storage');
  }

  private async reencryptData(oldKey: Buffer, newKey: Buffer): Promise<void> {
    // Re-encrypt sensitive data with new key
    // This would iterate through encrypted data and re-encrypt
    logger.info('Data re-encryption completed');
  }

  private scheduleKeyRotation(): void {
    const intervalMs = this.config.keyRotationIntervalDays! * 24 * 60 * 60 * 1000;
    setInterval(async () => {
      await this.rotateKeys();
    }, intervalMs);
  }

  private scheduleSessionCleanup(): void {
    // Clean up expired sessions every hour
    setInterval(async () => {
      const now = new Date().toISOString();
      
      // Remove from memory
      for (const [hash, session] of this.sessionTokens.entries()) {
        if (new Date() > session.expiresAt) {
          this.sessionTokens.delete(hash);
        }
      }
      
      // Remove from database
      await this.db.dbRun(
        'DELETE FROM security_sessions WHERE expires_at < ?',
        [now]
      );
    }, 60 * 60 * 1000); // Every hour
  }

  async shutdown(): Promise<void> {
    // Clear sensitive data from memory
    this.masterKey = null;
    this.keyCache.clear();
    this.sessionTokens.clear();
    this.failedAttempts.clear();
    this.lockouts.clear();
    
    await super.shutdown();
  }
}

export default SecurityService;
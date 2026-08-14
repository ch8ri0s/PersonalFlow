// SPDX-License-Identifier: EUPL-1.2
/**
 * Security-related service type definitions (biometrics, secure storage).
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

export interface BiometricAuthenticationService extends BaseService {
  // Platform capability detection
  getCapabilities(): Promise<
    ServiceResult<{
      available: boolean;
      platformSupported: boolean;
      methods: string[];
    }>
  >;

  // User biometric status and settings
  getStatus(userId: string): Promise<
    ServiceResult<{
      enabled: boolean;
      available: boolean;
      capabilities: any;
      lastAuth: number;
      isAuthenticated: boolean;
    }>
  >;

  // Authentication methods
  authenticate(reason?: string): Promise<
    ServiceResult<{
      success: boolean;
      timestamp: number;
      method: string;
    }>
  >;

  // Biometric configuration
  enable(userId: string): Promise<ServiceResult<boolean>>;
  disable(userId: string): Promise<ServiceResult<boolean>>;

  // Session management
  isAuthenticated(): Promise<ServiceResult<boolean>>;
  getSettings(): Promise<ServiceResult<Record<string, unknown>>>;

  // Testing and availability
  testAvailability(): Promise<
    ServiceResult<{
      available: boolean;
      methods: string[];
      error?: string;
    }>
  >;

  // Custom authentication prompts
  prompt(
    message: string,
    userId?: string
  ): Promise<
    ServiceResult<{
      success: boolean;
      timestamp: number;
      method: string;
    }>
  >;
}

// Secure Storage Service interface
export interface SecureStorageService {
  getEncryptionKey(keyId: string): Promise<ServiceResult<Buffer | null>>;
  setEncryptionKey(keyId: string, key: Buffer): Promise<ServiceResult<void>>;
  deleteEncryptionKey(keyId: string): Promise<ServiceResult<boolean>>;
  generateEncryptionKey(keyId: string): Promise<ServiceResult<Buffer>>;
  isAvailable(): boolean;
  listStoredKeys(): Promise<ServiceResult<string[]>>;
  getStorageStatus(): Promise<
    ServiceResult<{
      available: boolean;
      method: 'safeStorage' | 'fallback';
      storageDir: string;
      keysCount: number;
    }>
  >;
}

/**
 * Decomposed Settings Service
 * 
 * Settings are stored exclusively in the SQLite database located in the
 * Application Support directory. This ensures settings persist with the app
 * and are backed up with user data.
 */

// Main service
export { default as SettingsService } from './core/SettingsService';

// Core types and interfaces
export * from './core/SettingsTypes';
export * from './core/SettingsDefaults';

// Storage layer
export * from './storage/SettingsStorageInterface';
export { DatabaseSettingsStorage } from './storage/DatabaseSettingsStorage';

// Security
export { SettingsEncryption } from './security/SettingsEncryption';

// Validation
export { SettingsValidator } from './validation/SettingsValidator';
export { SettingsSanitizer } from './validation/SettingsSanitizer';
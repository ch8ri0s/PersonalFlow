// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings service type definitions and contact filter type.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';
import type { DatabaseService } from './database.types';

// Settings data type matching BDD specification
interface SettingsData {
  // General Settings
  language: 'en' | 'fr';
  theme: 'light' | 'dark' | 'system';
  contactsPerPage: 5 | 10 | 20 | 50 | 100;
  companiesPerPage: 5 | 10 | 20 | 50 | 100;

  // AI Settings
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;

  // Privacy Settings
  debugTraces: boolean;

  // Analytics Settings (user preferences only)
  analyticsSettings: {
    enabled: boolean;
    shareErrorData: boolean;
    shareUsageData: boolean;
    // Note: PostHog API keys are configured via environment variables
    // POSTHOG_API_KEY and POSTHOG_HOST, not user settings
  };

  // Additional dynamic settings
  syncEnabled?: boolean;
  syncFrequency?: string;
  syncLastRun?: string | null;
  aiEnabled?: boolean;
  notificationsEnabled?: boolean;
  defaultView?: string;
  startMinimized?: boolean;
  minimizeToTray?: boolean;
  devMode?: boolean;
  verboseLogging?: boolean;
  anthropicApiKey?: string;
  googleApiKey?: string;
  googleSearchEngineId?: string;
  syncCredentials?: Record<string, any>;
  syncPassword?: string;
  emailPassword?: string;
  databasePassword?: string;
  linkedinApiKey?: string;
  contactTableSort?: {
    field: string;
    direction: string;
  };
  contactTableCalculations?: Record<string, any>;
  aiSettings?: {
    model: string;
    useLocalModels: boolean;
  };
  syncSettings?: {
    autoSync: boolean;
    syncInterval: number;
  };
  linkedInSettings?: {
    useProxy: boolean;
  };
  [key: string]: any;
}

export interface ContactFilter {
  user_id?: string;
  org_id?: string;
  search?: string;
  sort?: string;
  sortBy?: string;
  order?: 'ASC' | 'DESC';
  sortOrder?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
  hasEmail?: boolean;
  hasPhone?: boolean;
  createdAfter?: Date;
  createdBefore?: Date;
  lastContactedAfter?: Date;
  lastContactedBefore?: Date;
}

// Settings service types
export interface SettingsService extends BaseService {
  db: DatabaseService | null;
  settings: SettingsData | null;
  userDataPath: string;
  initialized: boolean;
  initializing: boolean;
  getAll(): Promise<Record<string, any>>;
  get(key: string, defaultValue?: any): Promise<any>;
  set(key: string, value: any, encrypt?: boolean): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  resetSettings(): Promise<ServiceResult<boolean>>;
  getSettings(): Promise<Record<string, any>>;
  saveSettings(
    newSettings: Partial<SettingsData>
  ): Promise<ServiceResult<boolean>>;
  ensureSettingsTable(): Promise<boolean>;
  loadSettings(): Promise<void>;
  loadSettingsFromDb(): Promise<Record<string, any> | null>;
  saveSettingsToDb(): Promise<boolean>;
  getDefaultSettings(): Record<string, any>;
  shouldEncryptSetting(key: string): boolean;
  defaultSettings: Record<string, any>;
}

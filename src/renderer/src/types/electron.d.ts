import { Contact } from './contacts';
import type { ContactUpdateResponse, ContactCreateResponse } from './contacts';

interface ContactAPI {
  getContacts: () => Promise<Contact[]>;
  getContactById: (id: string) => Promise<Contact>;
  createContact: (contactData: Partial<Contact>) => Promise<{ success: boolean; data?: Contact }>;
  updateContact: (id: string, contactData: Partial<Contact>) => Promise<{ success: boolean; data?: Contact; error?: string }>;
  deleteContact: (id: string) => Promise<boolean>;
}

interface NotesAPI {
  getNotesByContactId: (contactId: string) => Promise<any[]>;
  saveNote: (note: any) => Promise<any>;
}

interface RemindersAPI {
  getUpcomingReminders: () => Promise<any[]>;
  getReminderById: (id: string) => Promise<any>;
  getRemindersByContactId: (contactId: string) => Promise<any[]>;
  saveReminder: (reminder: any) => Promise<any>;
}

interface OrganizationAPI {
  getOrganizations: () => Promise<any[]>;
  getOrganizationById: (id: string) => Promise<any>;
  createOrganization: (orgData: any) => Promise<any>;
  updateOrganization: (id: string, orgData: any) => Promise<any>;
  deleteOrganization: (id: string) => Promise<boolean>;
}

interface AIAPI {
  generateOutreachTemplate: (contactId: string, purpose: string) => Promise<string>;
  summarizeNotes: (contactId: string) => Promise<string>;
  getAvailableLocalModels: () => Promise<any[]>;
  changeLocalModel: (modelId: string) => Promise<boolean>;
  clearModelCache: () => Promise<boolean>;
}

interface SettingsAPI {
  getSettings: () => Promise<Record<string, any>>;
  saveSettings: (settings: Record<string, any>) => Promise<void>;
}

interface SyncAPI {
  startSync: () => Promise<void>;
  getSyncStatus: () => Promise<any>;
}

interface UserAPI {
  getCurrentUser: () => Promise<any>;
  updateUserProfile: (profileData: any) => Promise<boolean>;
  getOnboardingStatus: () => Promise<any>;
  updateOnboardingStatus: (step: string, completed: boolean) => Promise<boolean>;
}

interface UtilityAPI {
  resetDatabase: () => Promise<void>;
}

interface EventAPI {
  on: (channel: string, callback: (...args: any[]) => void) => (() => void) | null;
}

interface AppInfoAPI {
  appVersion: string;
  isDev: boolean;
}

interface MigrationAPI {
  runMigrations: () => Promise<boolean>;
  revertLastMigration: () => Promise<boolean>;
  createMigration: (name: string) => Promise<string>;
  getPendingMigrations: () => Promise<string[]>;
  getExecutedMigrations: () => Promise<string[]>;
}

interface LogAPI {
  log: (level: string, message: string, meta?: any) => void;
}

// Add keychain API interface
interface KeychainAPI {
  'keychain:get': (key: string) => Promise<string | null>;
  'keychain:set': (key: string, password: string) => Promise<void>;
  'keychain:delete': (key: string) => Promise<boolean>;
}

// Add LinkedIn API interface
interface LinkedInAPI {
  'linkedin:getCredentialStatus': () => Promise<{
    hasCredentials: boolean;
    accessible: boolean;
    isLoggedIn: boolean;
    lastChecked: string | null;
    email?: string;
    supports2FA: boolean;
    credentialIntegrity: string;
    error?: string;
  }>;
  'linkedin:getCredentials': () => Promise<{ 
    email: string;
    lastValidated?: string;
    hasPassword: boolean;
    passwordLength: number;
  } | null>;
  'linkedin:saveCredentials': (credentials: { email: string; password: string }) => Promise<{
    success: boolean;
    message: string;
    loginValidation?: {
      success: boolean;
      requires2FA: boolean;
      message: string;
    };
    requires2FA?: boolean;
    timestamp?: string;
    validationErrors?: {
      email?: string;
      password?: string;
      general?: string;
    };
  }>;
  'linkedin:clearCredentials': () => Promise<{ 
    success: boolean; 
    message?: string;
    verified: boolean;
    timestamp?: string;
  }>;
  'linkedin:validateLogin': () => Promise<{ 
    success: boolean; 
    message?: string;
    requires2FA?: boolean;
    timestamp?: string | null;
  }>;
  'linkedin:validateOnStartup': () => Promise<{
    success: boolean;
    message: string;
    credentials: {
      hasCredentials: boolean;
      accessible: boolean;
      lastValidated: string | null;
      email?: string;
    };
    session: {
      valid: boolean;
      checked: boolean;
    };
    timestamp: string;
  }>;
  'linkedin:check2FAStatus': () => Promise<{
    success: boolean;
    message: string;
    active2FA: boolean;
    challenge?: any;
    browserWindowOpen?: boolean;
    supportedMethods?: string[];
  }>;
  'linkedin:scrapeProfile': (query: string) => Promise<any>;
  'linkedin:scrapeProfileEnhanced': (params: { query: string; options: any }) => Promise<any>;
  'linkedin:start-debug-session': (query: string, options?: {
    visible?: boolean;
    autoSelection?: boolean;
    confidenceThreshold?: number;
  }) => Promise<{
    success: boolean;
    sessionId?: string;
    message?: string;
    error?: string;
  }>;
  'linkedin:get-debug-session-info': (sessionId: string) => Promise<{
    success: boolean;
    sessionInfo?: {
      sessionId: string;
      query: string;
      currentStep: string;
      isPaused: boolean;
      navigationHistory: Array<{
        url: string;
        title: string;
        timestamp: number;
        action: string;
        timing: {
          loadTime: number;
          domContentLoaded: number;
          networkIdle: number;
        };
      }>;
      searchFindings: Array<{
        searchUrl: string;
        totalResults: number;
        candidatesExtracted: number;
        searchFilters: string[];
        searchTiming: {
          searchTime: number;
          extractionTime: number;
          scoringTime: number;
        };
        allCandidates: Array<{
          profileUrl: string;
          name: string;
          headline?: string;
          company?: string;
          location?: string;
          confidenceScore: number;
          matchReason: string;
          extractionDetails?: {
            searchResultIndex: number;
            nameMatchType: 'exact' | 'partial' | 'fuzzy';
            companyMatch: boolean;
            locationMatch: boolean;
            headlineKeywords: string[];
          };
        }>;
        rejectedCandidates: Array<{
          candidate: any;
          rejectionReason: string;
        }>;
      }>;
      profileCandidates: any[];
      screenshotCount: number;
      startTime: number;
      elapsed: number;
    };
    error?: string;
  }>;
  'linkedin:debug-enhanced-search': (sessionId: string, query: string, options?: {
    confidenceThreshold?: number;
    maxCandidates?: number;
    autoSelect?: boolean;
  }) => Promise<{
    success: boolean;
    selectedProfile?: any;
    findings?: any;
    navigationSteps?: number;
    screenshots?: number;
    error?: string;
  }>;
  'linkedin:get-active-debug-sessions': () => Promise<{
    success: boolean;
    sessions?: string[];
    error?: string;
  }>;
  'linkedin:end-debug-session': (sessionId: string) => Promise<{
    success: boolean;
    summary?: any;
    error?: string;
  }>;
  'linkedin:debug-selection-response': (selectedCandidate: any) => Promise<{
    success: boolean;
  }>;
  'linkedin:check-credentials': () => Promise<{
    hasCredentials: boolean;
    accessible: boolean;
    lastValidated: string | null;
    email?: string;
  }>;
  'linkedin:save-credentials': (credentials: { 
    email: string; 
    password: string; 
    lastValidated?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  'linkedin:clear-credentials': () => Promise<{ success: boolean }>;
  'linkedin:scrape-profile': (query: string, options?: { debugMode?: boolean }) => Promise<{
    success: boolean;
    data?: any;
    error?: string;
  }>;
  'linkedin:validate-on-startup': () => Promise<{
    hasCredentials: boolean;
    accessible: boolean;
    lastValidated: string | null;
    email?: string;
  }>;
  'linkedin:manual-login': () => Promise<{ success: boolean; message?: string }>;
}

// Add generic invoke method for LinkedIn integration and other direct IPC calls
interface InvokeAPI {
  invoke: (channel: string, ...args: any[]) => Promise<any>;
}

// Add Analytics API interface
interface AnalyticsAPI {
  analyticsEnable: (apiKey?: string, host?: string) => Promise<{ success: boolean; error?: string }>;
  analyticsDisable: () => Promise<{ success: boolean; error?: string }>;
  analyticsTrack: (event: string, properties?: Record<string, any>) => Promise<void>;
  analyticsIdentify: (userId?: string, properties?: Record<string, any>) => Promise<void>;
  analyticsPage: (pageName: string, properties?: Record<string, any>) => Promise<void>;
  analyticsTrackError: (errorData: {
    error: { name: string; message: string; stack?: string };
    context?: Record<string, any>;
    userId?: string;
    service?: string;
    action?: string;
  }) => Promise<void>;
  analyticsGetStatus: () => Promise<{ enabled: boolean; userId: string | null; sessionId: string }>;
  analyticsFlush: () => Promise<void>;
}

interface ElectronAPI extends ContactAPI,
  NotesAPI,
  RemindersAPI,
  OrganizationAPI,
  AIAPI,
  SettingsAPI,
  SyncAPI,
  UserAPI,
  UtilityAPI,
  EventAPI,
  AppInfoAPI,
  MigrationAPI,
  LogAPI,
  KeychainAPI,
  LinkedInAPI,
  InvokeAPI,
  AnalyticsAPI {}

declare global {
  interface Window {
    api: {
      // Contact management
      getContacts: () => Promise<Contact[]>;
      getContactById: (id: string) => Promise<Contact>;
      createContact: (contact: Partial<Contact>) => Promise<ContactCreateResponse>;
      updateContact: (id: string, contact: Partial<Contact>) => Promise<ContactUpdateResponse>;
      deleteContact: (id: string) => Promise<boolean>;
      
      // Settings management
      getSettings: () => Promise<Record<string, any>>;
      saveSettings: (settings: Record<string, any>) => Promise<void>;
      
      // Logging
      log: (level: string, message: string, meta?: any) => void;
      
      // Generic invoke for LinkedIn and other integrations
      invoke: (channel: string, ...args: any[]) => Promise<any>;
      
      // Event listeners - FIXED: Added missing event methods
      on: (channel: string, callback: (...args: any[]) => void) => (() => void) | null;
      removeListener: (channel: string, callback: (...args: any[]) => void) => void;
      removeAllListeners: (channel: string) => void;
      
      // LinkedIn integration methods
      'linkedin:getCredentialStatus': () => Promise<{ hasCredentials: boolean; accessible: boolean; isLoggedIn: boolean; lastChecked: string | null; supports2FA: boolean }>;
      'linkedin:getCredentials': () => Promise<{ email: string; lastValidated: string; hasPassword: boolean; passwordLength: number } | null>;
      'linkedin:saveCredentials': (credentials: { email: string; password: string }) => Promise<{ success: boolean; message: string; loginValidation?: { success: boolean; requires2FA: boolean; message: string }; requires2FA?: boolean; timestamp?: string }>;
      'linkedin:clearCredentials': () => Promise<{ success: boolean; message: string; verified: boolean; timestamp?: string }>;
      'linkedin:clear-credentials': () => Promise<{ success: boolean }>;
      'linkedin:validateLogin': () => Promise<{ success: boolean; message: string; requires2FA: boolean; timestamp?: string | null }>;
      'linkedin:scrape-profile': (query: string, options?: { debugMode?: boolean; visible?: boolean }) => Promise<{ success: boolean; data?: any; error?: string }>;
      'linkedin:check2FAStatus': () => Promise<{ success: boolean; active2FA: boolean; challenge: any; message: string; browserWindowOpen: boolean; supportedMethods: string[] }>;
      'linkedin:manual-login': () => Promise<{ success: boolean; message?: string }>;
      
      // Analytics methods
      analyticsEnable: (apiKey?: string, host?: string) => Promise<{ success: boolean; error?: string }>;
      analyticsDisable: () => Promise<{ success: boolean; error?: string }>;
      analyticsTrack: (event: string, properties?: Record<string, any>) => Promise<void>;
      analyticsIdentify: (userId?: string, properties?: Record<string, any>) => Promise<void>;
      analyticsPage: (pageName: string, properties?: Record<string, any>) => Promise<void>;
      analyticsTrackError: (errorData: {
        error: { name: string; message: string; stack?: string };
        context?: Record<string, any>;
        userId?: string;
        service?: string;
        action?: string;
      }) => Promise<void>;
      analyticsGetStatus: () => Promise<{ enabled: boolean; userId: string | null; sessionId: string }>;
      analyticsFlush: () => Promise<void>;
    }
  }
}

export type { ElectronAPI, ContactAPI, NotesAPI, RemindersAPI, OrganizationAPI, AIAPI, SettingsAPI, SyncAPI, UserAPI, UtilityAPI, EventAPI, AppInfoAPI, MigrationAPI, LogAPI }; 
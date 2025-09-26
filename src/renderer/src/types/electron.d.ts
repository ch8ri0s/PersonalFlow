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

// Add Public LinkedIn API interface
interface PublicLinkedInAPI {
  publicLinkedIn: {
    searchLinkedInProfile: (query: string) => Promise<any>;
    searchWikipedia: (query: string) => Promise<any>;
    enhanceContact: (contactData: any) => Promise<any>;
  };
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

interface ElectronAPI extends 
  ContactAPI,
  NotesAPI,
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
  PublicLinkedInAPI,
  AnalyticsAPI {
    // Add any additional methods that are not covered by the interfaces
    [key: string]: any;
}

declare global {
  interface Window {
    api: ElectronAPI;
    kg: {
      // Legacy query method for backward compatibility
      query: (operation: string, params?: any) => Promise<any>;
      system: (operation: string, params?: any) => Promise<any>;

      // Modern KG-first interface
      invoke: (channel: string, params?: any) => Promise<any>;

      // Core entity operations
      entity: {
        create: (type: string, data: any) => Promise<any>;
        get: (id: string) => Promise<any>;
        update: (id: string, data: any) => Promise<any>;
        delete: (id: string) => Promise<any>;
        search: (query: any) => Promise<any>;
        getByType: (type: string, filters?: any) => Promise<any>;
      };

      // Relationship operations
      relation: {
        create: (fromId: string, toId: string, type: string, properties?: any) => Promise<any>;
        get: (id: string) => Promise<any>;
        delete: (id: string) => Promise<any>;
        traverse: (entityId: string, options?: any) => Promise<any>;
        network: (entityId: string, degrees?: number) => Promise<any>;
      };

      // Unified search
      search: {
        semantic: (query: string, options?: any) => Promise<any>;
        byEmail: (email: string) => Promise<any>;
        byPhone: (phone: string) => Promise<any>;
        duplicates: (entityId: string) => Promise<any>;
        fullText: (query: string, entityTypes?: string[]) => Promise<any>;
      };

      // Workflow operations
      workflow: {
        createContact: (data: any) => Promise<any>;
        mergeEntities: (primaryId: string, secondaryIds: string[]) => Promise<any>;
        importData: (data: any, format: string) => Promise<any>;
        deduplicateAll: () => Promise<any>;
      };

      // Intelligence/AI operations
      intelligence: {
        generateText: (prompt: string, options?: any) => Promise<any>;
        enrichEntity: (entityId: string, options?: any) => Promise<any>;
        extractEntities: (text: string, options?: any) => Promise<any>;
        generateEmbedding: (text: string) => Promise<any>;
      };

      // Settings as entities
      settings: {
        get: (key?: string) => Promise<any>;
        set: (key: string, value: any) => Promise<any>;
        getAll: () => Promise<any>;
        update: (settings: any) => Promise<any>;
      };

      // User management
      user: {
        getCurrent: () => Promise<any>;
        update: (data: any) => Promise<any>;
        getPreferences: () => Promise<any>;
        setPreference: (key: string, value: any) => Promise<any>;
      };

      // System utilities
      system: {
        getAppInfo: () => Promise<any>;
        openExternal: (url: string) => Promise<any>;
      };

      // Events
      on: (channel: string, callback: (...args: any[]) => void) => () => void;
    };
  }
}

export type { ElectronAPI, ContactAPI, NotesAPI, OrganizationAPI, AIAPI, SettingsAPI, SyncAPI, UserAPI, UtilityAPI, EventAPI, AppInfoAPI, MigrationAPI, LogAPI, LinkedInAPI }; 
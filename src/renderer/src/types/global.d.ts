/**
 * Global type definitions for the application
 */

import { Contact } from '../../../types/database';
import { ServiceResult } from '../../../types/services';
import { Entity, EntityNetwork, Observation, EntityStats, ObservationSummary } from '../../../types/knowledgeGraph';

interface Window {
  api: {
    // System & Settings
    saveSettings: (settings: Record<string, any>) => Promise<{ success: boolean; error?: string }>;
    getSettings: () => Promise<Record<string, any>>;
    resetDatabase: () => Promise<void>;
    getAppVersion: () => Promise<string>;
    log: (level: string, message: string, meta?: any) => Promise<void>;

    // LinkedIn Integration
    'linkedin:getCredentialStatus': () => Promise<{
      hasCredentials: boolean;
      isLoggedIn: boolean;
      lastChecked: string | null;
    }>;
    'linkedin:getCredentials': () => Promise<{
      email: string;
    } | null>;
    'linkedin:saveCredentials': (credentials: {
      email: string;
      password: string;
    }) => Promise<{
      success: boolean;
      message: string;
    }>;
    'linkedin:clearCredentials': () => Promise<{
      success: boolean;
      message?: string;
    }>;
    'linkedin:testLogin': () => Promise<{
      success: boolean;
      message: string;
    }>;
    'linkedin:scrapeProfile': (query: string) => Promise<{
      profileUrl?: string;
      company?: { name: string };
      headline?: string;
      location?: { name: string };
      industry?: string;
      email?: string;
      phone?: string;
      firstName: string;
      lastName: string;
    } | null>;

    // Organizations
    'organization:create': (data: any) => Promise<any>;
    'organization:update': (id: string, data: any) => Promise<any>;
    'organization:delete': (id: string) => Promise<any>;
    'organization:getAll': (params?: any) => Promise<any>;
    'organization:getById': (id: string) => Promise<any>;
    'organization:getByUser': (userId: string) => Promise<any>;
    'organization:search': (query: string) => Promise<any>;

    // Biometric Authentication
    'biometric:getCapabilities': () => Promise<{
      success: boolean;
      data?: {
        touchID: boolean;
        faceID: boolean;
        windowsHello: boolean;
        available: boolean;
        platform: string;
      };
      message?: string;
      error?: string;
    }>;
    'biometric:getStatus': (userId: string) => Promise<{
      success: boolean;
      data?: {
        enabled: boolean;
        available: boolean;
        capabilities: {
          touchID: boolean;
          faceID: boolean;
          windowsHello: boolean;
          available: boolean;
          platform: string;
        };
        lastAuth: number;
        isAuthenticated: boolean;
      };
      message?: string;
      error?: string;
    }>;
    'biometric:authenticate': (reason?: string) => Promise<{
      success: boolean;
      data?: {
        success: boolean;
        method: string;
        timestamp: number;
        error?: string;
      };
      message?: string;
      error?: string;
    }>;
    'biometric:enable': (userId: string) => Promise<{
      success: boolean;
      message?: string;
      error?: string;
    }>;
    'biometric:disable': (userId: string) => Promise<{
      success: boolean;
      message?: string;
      error?: string;
    }>;
    'biometric:isAuthenticated': () => Promise<{
      success: boolean;
      data?: { isAuthenticated: boolean };
      message?: string;
      error?: string;
    }>;
    'biometric:getSettings': () => Promise<{
      success: boolean;
      data?: {
        enabled: boolean;
        preferredMethod: string;
        fallbackToPassword: boolean;
        autoLockTimeout: number;
        lastAuthTimestamp: number;
      };
      message?: string;
      error?: string;
    }>;
    'biometric:testAvailability': () => Promise<{
      success: boolean;
      data?: {
        available: boolean;
        platform: string;
        methods: {
          touchID: boolean;
          faceID: boolean;
          windowsHello: boolean;
        };
        testTimestamp: number;
      };
      message?: string;
      error?: string;
    }>;
    'biometric:prompt': (message: string, userId?: string) => Promise<{
      success: boolean;
      data?: {
        success: boolean;
        method: string;
        timestamp: number;
        error?: string;
      };
      message?: string;
      error?: string;
    }>;

    // Contacts
    'contact:create': (data: Partial<Contact>) => Promise<ServiceResult<Contact>>;
    'contact:update': (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>;
    'contact:delete': (id: string) => Promise<ServiceResult<boolean>>;
    'contact:getAll': (params?: any) => Promise<Contact[]>;
    'contact:getById': (id: string) => Promise<Contact>;
    'contact:getByUser': (userId: string) => Promise<Contact[]>;
    'contact:getByOrg': (orgId: string) => Promise<Contact[]>;
    'contact:search': (query: string) => Promise<Contact[]>;
    'contact:addTag': (contactId: string, tagId: string) => Promise<ServiceResult<boolean>>;
    'contact:removeTag': (contactId: string, tagId: string) => Promise<ServiceResult<boolean>>;
    'contact:getTags': (contactId: string) => Promise<string[]>;
    'contact:updateLastContacted': (
      contactId: string,
      timestamp: number
    ) => Promise<ServiceResult<boolean>>;
    getContacts: () => Promise<Contact[]>;
    getContactById: (id: string) => Promise<Contact>;
    getNotesByContactId: (contactId: string) => Promise<Note[]>;
    getRemindersByContactId: (contactId: string) => Promise<Reminder[]>;
    deleteContact: (id: string) => Promise<ServiceResult<boolean>>;
    updateContact: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>;

    // Reminders
    completeReminder: (id: string) => Promise<any>;
    getUpcomingReminders: () => Promise<any>;

    // AI & Models
    getAvailableLocalModels: () => Promise<{
      success: boolean;
      models: string[];
      message?: string;
    }>;
    changeLocalModel: (
      modelId: string
    ) => Promise<{ success: boolean; message: string }>;
    clearModelCache: () => Promise<{ success: boolean; message: string }>;

    // AI Agents
    invoke: (channel: string, ...args: any[]) => Promise<any>;
    on: (
      channel: string,
      callback: (percent: number, message: string) => void
    ) => void;
    removeAllListeners: (channel: string) => void;

    // Sync
    startSync: () => Promise<any>;

    // Enrichment history
    'enrichment:get-history': (contactId: string, minConfidence?: number) => Promise<ServiceResult<any[]>>;
    'enrichment:get-stats': (contactId?: string) => Promise<ServiceResult<any[]>>;
    'enrichment:get-recent': (limit?: number) => Promise<ServiceResult<any[]>>;

    // Other services as needed
  };

  // ElectronAPI interface for components that use window.electronAPI
  electronAPI?: {
    knowledgeGraph?: {
      getEntityByContactId: (contactId: string) => Promise<ServiceResult<Entity>>;
      getEntityByCompanyId: (companyId: string) => Promise<ServiceResult<Entity>>;
      getEntityNetwork: (entityId: string, degrees?: number) => Promise<ServiceResult<EntityNetwork>>;
      getContactRelationships: (contactId: string) => Promise<any>;
      getCompanyRelationships: (companyId: string) => Promise<any>;
    };
    publicLinkedIn?: {
      enhanceContact: (contact: any) => Promise<any>;
    };
    getEntityByContactId?: (contactId: string) => Promise<ServiceResult<Entity>>;
    getEntityByCompanyId?: (companyId: string) => Promise<ServiceResult<Entity>>;
    getEntityNetwork?: (entityId: string, degrees?: number) => Promise<ServiceResult<EntityNetwork>>;
    getContactRelationships?: (contactId: string) => Promise<any>;
    getCompanyRelationships?: (companyId: string) => Promise<any>;
  };

  // Alternative electron interface used by some components
  electron?: {
    invoke: (channel: string, ...args: any[]) => Promise<any>;
  };
}

// Add Note and Reminder types
interface Note {
  id: string;
  content: string;
  created_at: number;
  updated_at: number;
  contact_id: string;
}

interface Reminder {
  id: string;
  title: string;
  description?: string;
  due_date: number;
  completed: boolean;
  contact_id: string;
  created_at: number;
  updated_at: number;
}

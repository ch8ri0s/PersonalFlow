/**
 * Global type definitions for the application
 */

import { Contact } from '../../../types/database';
import { ServiceResult } from '../../../types/services';

interface Window {
  api: {
    // System & Settings
    saveSettings: (settings: Record<string, any>) => Promise<void>;
    getSettings: () => Promise<Record<string, any>>;
    resetDatabase: () => Promise<void>;
    getAppVersion: () => Promise<string>;
    log: (level: string, message: string, meta?: any) => Promise<void>;

    // Organizations
    'organization:create': (data: any) => Promise<any>;
    'organization:update': (id: string, data: any) => Promise<any>;
    'organization:delete': (id: string) => Promise<any>;
    'organization:getAll': (params?: any) => Promise<any>;
    'organization:getById': (id: string) => Promise<any>;
    'organization:getByUser': (userId: string) => Promise<any>;
    'organization:search': (query: string) => Promise<any>;
    getOrganizations: () => Promise<any>;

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
    getNotesByContactId: (contactId: string) => Promise<any>;
    getRemindersByContactId: (contactId: string) => Promise<any>;
    deleteContact: (id: string) => Promise<ServiceResult<boolean>>;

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

    // Other services as needed
  };
}

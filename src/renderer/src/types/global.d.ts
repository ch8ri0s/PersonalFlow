/**
 * Global type definitions for the application
 */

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
    'contact:create': (data: any) => Promise<any>;
    'contact:update': (id: string, data: any) => Promise<any>;
    'contact:delete': (id: string) => Promise<any>;
    'contact:getAll': (params?: any) => Promise<any>;
    'contact:getById': (id: string) => Promise<any>;
    'contact:getByUser': (userId: string) => Promise<any>;
    'contact:getByOrg': (orgId: string) => Promise<any>;
    'contact:search': (query: string) => Promise<any>;
    'contact:addTag': (contactId: string, tagId: string) => Promise<any>;
    'contact:removeTag': (contactId: string, tagId: string) => Promise<any>;
    'contact:getTags': (contactId: string) => Promise<any>;
    'contact:updateLastContacted': (
      contactId: string,
      timestamp: number
    ) => Promise<any>;
    getContacts: () => Promise<any>;
    getContactById: (id: string) => Promise<any>;
    getNotesByContactId: (contactId: string) => Promise<any>;
    getRemindersByContactId: (contactId: string) => Promise<any>;
    deleteContact: (id: string) => Promise<any>;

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

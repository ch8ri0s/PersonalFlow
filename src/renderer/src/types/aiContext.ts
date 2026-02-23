// SPDX-License-Identifier: EUPL-1.2
/**
 * Enhanced AI Context Types
 * Provides granular context data for AI Assistant Panel
 */

export interface AIContextData {
  pageType: string;
  selectedItems: any[];
  currentView: string;
  userActions: string[];
  metadata?: Record<string, any>;
}

export interface ContactContextData extends AIContextData {
  pageType: 'contacts' | 'contact-detail';
  selectedItems: Contact[];
  currentView: 'list' | 'detail' | 'edit' | 'new';
  userActions: Array<
    'viewing' | 'editing' | 'creating' | 'searching' | 'filtering'
  >;
  metadata?: {
    totalContacts?: number;
    filteredCount?: number;
    lastInteraction?: Date;
    duplicatesDetected?: number;
  };
}

export interface CompanyContextData extends AIContextData {
  pageType: 'companies';
  selectedItems: Organization[];
  currentView: 'list' | 'detail' | 'analysis';
  userActions: Array<'viewing' | 'analyzing' | 'searching' | 'filtering'>;
  metadata?: {
    totalCompanies?: number;
    industryFocus?: string[];
    recentActivity?: any[];
  };
}

export interface ReminderContextData extends AIContextData {
  pageType: 'reminders';
  selectedItems: Reminder[];
  currentView: 'list' | 'calendar' | 'detail';
  userActions: Array<
    'viewing' | 'creating' | 'editing' | 'completing' | 'scheduling'
  >;
  metadata?: {
    totalReminders?: number;
    upcomingCount?: number;
    overdueCoun?: number;
    categories?: string[];
  };
}

export interface NetworkContextData extends AIContextData {
  pageType: 'network';
  selectedItems: Report[];
  currentView: 'list' | 'detail' | 'analytics' | 'export';
  userActions: Array<
    'viewing' | 'generating' | 'exporting' | 'analyzing' | 'filtering'
  >;
  metadata?: {
    reportType?: string;
    dateRange?: {
      start: Date;
      end: Date;
    };
    metrics?: Record<string, number>;
  };
}

export interface DashboardContextData extends AIContextData {
  pageType: 'dashboard';
  selectedItems: any[];
  currentView: 'overview' | 'analytics' | 'recent' | 'insights';
  userActions: Array<'viewing' | 'analyzing' | 'navigating'>;
  metadata?: {
    widgets?: string[];
    timeframe?: string;
    focusArea?: string;
  };
}

export interface SettingsContextData extends AIContextData {
  pageType: 'settings';
  selectedItems: any[];
  currentView: 'general' | 'integrations' | 'ai' | 'data' | 'security';
  userActions: Array<'configuring' | 'syncing' | 'testing' | 'updating'>;
  metadata?: {
    activeTab?: string;
    integrationStatus?: Record<string, boolean>;
  };
}

// Base types (assuming these exist elsewhere)
export interface Contact {
  id: string;
  name: string;
  email?: string;
  company?: string;
  [key: string]: any;
}

export interface Organization {
  id: string;
  name: string;
  industry?: string;
  [key: string]: any;
}

export interface Reminder {
  id: string;
  title: string;
  dueDate: Date;
  completed: boolean;
  [key: string]: any;
}

export interface Report {
  id: string;
  name: string;
  type: string;
  generatedAt: Date;
  [key: string]: any;
}

// Union type for all context data
export type AIContext =
  | ContactContextData
  | CompanyContextData
  | ReminderContextData
  | NetworkContextData
  | DashboardContextData
  | SettingsContextData;

// Helper function to create context data
export function createAIContext<T extends AIContextData>(
  pageType: string,
  selectedItems: any[] = [],
  currentView: string = 'list',
  userActions: string[] = ['viewing'],
  metadata?: Record<string, any>
): T {
  return {
    pageType,
    selectedItems,
    currentView,
    userActions,
    metadata,
  } as T;
}

/**
 * Common TypeScript interfaces used across the renderer components
 */

export interface Contact {
  id: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  email?: string;
  phone?: string;
  organization?: string;
  company?: string;
  job_title?: string;
  address?: string;
  website?: string;
  linkedin?: string;
  twitter?: string;
  birthday?: string | number;
  tags?: string[];
  notes?: string[];
  created_at: number;
  updated_at: number;
  [key: string]: any; // For any additional properties
}

export interface Organization {
  id: string;
  name: string;
  description?: string;
  website?: string;
  industry?: string;
  size?: string;
  location?: string;
  linkedinUrl?: string;
  tags?: string[];
  created_at: number;
  updated_at: number;
  [key: string]: any; // For any additional properties
}

export interface Tag {
  id: string;
  name: string;
  color?: string;
  created_at: number;
}

export interface Note {
  id: string;
  contact_id: string;
  content: string;
  created_at: number;
  updated_at?: number;
}

export interface Reminder {
  id: string;
  contact_id: string;
  contact_name?: string;
  title: string;
  description?: string;
  remind_at: number;
  due_date: number; // Timestamp of when the reminder is due
  reminder_date?: number; // Alias for due_date
  note?: string;
  completed: boolean;
  created_at?: number;
  updated_at?: number;
}

export interface Interaction {
  id: string;
  contact_id: string;
  type: string;
  metadata?: Record<string, any>;
  occurred_at: number;
}

export interface User {
  id: number;
  passphrase_hash?: string;
  created_at: number;
}

export interface AIModel {
  id: string;
  name: string;
  size: 'small' | 'large';
  quantized?: boolean;
}

export interface AppSettings {
  language?: string;
  contactsPerPage?: number;
  showCompanyInContacts?: boolean;
  showTitleInContacts?: boolean;
  syncEnabled?: boolean;
  syncFrequency?: number;
  syncLastRun?: number;
  aiEnabled?: boolean;
  aiModel?: 'local' | 'openai' | 'anthropic' | 'mistral';
  openaiApiKey?: string;
  anthropicApiKey?: string;
  mistralApiKey?: string;
  localAiEnabled?: boolean;
  preferredLocalModel?: string;
  remindersEnabled?: boolean;
  reminderAdvanceNotice?: number;
  [key: string]: any;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SearchParams {
  query?: string;
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
  [key: string]: any;
}

// Component prop interfaces
export interface HeaderProps {
  darkMode: boolean;
  toggleDarkMode: () => void;
  toggleSidebar: () => void;
}

export interface SidebarProps {
  collapsed: boolean;
  currentPath: string;
  onCollapse: () => void;
}

export interface ContactListProps {
  contacts?: Contact[];
  loading?: boolean;
  onContactClick?: (contact: Contact) => void;
  onCreateContact?: () => void;
  onDeleteContact?: (id: string) => void;
  showActions?: boolean;
}

export interface ContactFormProps {
  contact?: Contact;
  onSubmit: (contact: Partial<Contact>) => void;
  onCancel?: () => void;
  loading?: boolean;
}

export interface OrganizationListProps {
  organizations?: Organization[];
  loading?: boolean;
  isLoading?: boolean;
  onSelect: (organization: Organization) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

export interface OrganizationFormProps {
  initialData?: Organization | null;
  onSubmit: (data: Organization) => void;
  onCancel: () => void;
  isLoading?: boolean;
}

export interface OrganizationDetailProps {
  organization?: Organization;
  contacts?: Contact[];
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onEnrichFromLinkedIn?: (id: string) => void;
  isLoading?: boolean;
  isEnriching?: boolean;
}

export interface ReminderListProps {
  reminders?: Reminder[];
  loading?: boolean;
  onCompleteReminder?: (id: string) => void;
  onDeleteReminder?: (id: string) => void;
}

export interface SettingsProps {
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: React.Dispatch<React.SetStateAction<'light' | 'dark' | 'system'>>;
}

// Export contact-related types
export type { Contact, ContactUpdateResponse, ContactCreateResponse } from './contacts';

// Export electron-specific types
export type {
  ElectronHandler,
  IpcRendererHandler,
  IpcMainHandler
} from './electron';

// Export global types
export type {
  Theme,
  Language,
  UserPreferences
} from './global';

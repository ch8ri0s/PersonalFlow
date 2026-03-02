// SPDX-License-Identifier: EUPL-1.2
export interface Settings {
  theme?: 'light' | 'dark' | 'system';
  contactTableSort?: {
    field: string;
    direction: 'asc' | 'desc';
  };
  contactTableCalculations?: Record<string, string>;
  contactsPerPage?: number;
  aiSettings?: {
    model?: string;
    useLocalModels?: boolean;
  };
  syncSettings?: {
    autoSync?: boolean;
    syncInterval?: number;
  };
  linkedInSettings?: {
    apiKey?: string;
    useProxy?: boolean;
  };
  // ... other settings
}

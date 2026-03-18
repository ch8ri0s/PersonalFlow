// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { User, Building2, Activity } from 'lucide-react';

interface ContextInfo {
  title: string;
  subtitle: string;
  icon: React.ElementType;
  status: 'ready' | 'selected' | 'processing' | 'waiting' | 'error';
  statusText: string;
}

interface SelectedData {
  name?: string;
  company?: string;
  contactCount?: number;
}

export const getContextInfo = (
  currentPage: string,
  selectedData?: SelectedData
): ContextInfo => {
  switch (currentPage) {
    case 'dashboard':
    case 'home':
      return getDashboardContext();
    case 'contacts':
      return getContactsContext(selectedData);
    case 'companies':
      return getCompaniesContext(selectedData);
    default:
      return getDefaultContext();
  }
};

const getDashboardContext = (): ContextInfo => ({
  title: 'Data Overview',
  subtitle: 'Ready to analyze your CRM data',
  icon: Activity,
  status: 'ready',
  statusText: 'AI Ready',
});

const getContactsContext = (selectedData?: SelectedData): ContextInfo => {
  if (selectedData) {
    return {
      title: selectedData.name || 'Unknown Contact',
      subtitle: selectedData.company || 'No company',
      icon: User,
      status: 'selected',
      statusText: 'Contact Selected',
    };
  }
  return {
    title: 'Contacts View',
    subtitle: 'Select a contact to analyze',
    icon: User,
    status: 'waiting',
    statusText: 'No Selection',
  };
};

const getCompaniesContext = (selectedData?: SelectedData): ContextInfo => {
  if (selectedData) {
    return {
      title: selectedData.name || 'Unknown Company',
      subtitle: `${selectedData.contactCount || 0} contacts`,
      icon: Building2,
      status: 'selected',
      statusText: 'Company Selected',
    };
  }
  return {
    title: 'Companies View',
    subtitle: 'Select a company to analyze',
    icon: Building2,
    status: 'waiting',
    statusText: 'No Selection',
  };
};

const getDefaultContext = (): ContextInfo => ({
  title: 'AI Assistant',
  subtitle: 'Ready to help',
  icon: Activity,
  status: 'ready',
  statusText: 'Ready',
});

export const getStatusColor = (status: ContextInfo['status']): string => {
  switch (status) {
    case 'ready':
    case 'selected':
      return 'text-success-600 dark:text-success-400';
    case 'processing':
      return 'text-action-primary dark:text-info-400';
    case 'waiting':
      return 'text-muted-foreground';
    case 'error':
      return 'text-error-600 dark:text-error-300';
    default:
      return 'text-muted-foreground';
  }
};

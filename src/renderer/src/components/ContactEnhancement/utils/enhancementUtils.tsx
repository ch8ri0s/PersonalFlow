// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, Building, Shield } from 'lucide-react';

export const getSourceIcon = (source: string): React.ReactNode => {
  if (source === 'linkedin') return <Building className="w-3 h-3" />;
  if (source === 'google') return <Globe className="w-3 h-3" />;
  return <Shield className="w-3 h-3" />;
};

export const getSourceColor = (source: string): string => {
  if (source === 'linkedin') return 'bg-action-accent text-action-primary';
  if (source === 'google') return 'bg-green-accent text-green-primary';
  return 'bg-accent text-accent-foreground';
};

export const getConfidenceColor = (confidence: number): string => {
  if (confidence >= 0.8) return 'text-success-600 dark:text-success-400';
  if (confidence >= 0.6) return 'text-warning-600 dark:text-warning-400';
  return 'text-error-600 dark:text-error-300';
};

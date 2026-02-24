// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, Building, Shield } from 'lucide-react';

export const getSourceIcon = (source: string): React.ReactNode => {
  if (source === 'linkedin') return <Building className="w-3 h-3" />;
  if (source === 'google') return <Globe className="w-3 h-3" />;
  return <Shield className="w-3 h-3" />;
};

export const getSourceColor = (source: string): string => {
  if (source === 'linkedin') return 'bg-blue-accent text-blue-primary';
  if (source === 'google') return 'bg-green-accent text-green-primary';
  return 'bg-accent text-accent-foreground';
};

export const getConfidenceColor = (confidence: number): string => {
  if (confidence >= 0.8) return 'text-green-600 dark:text-green-400';
  if (confidence >= 0.6) return 'text-yellow-600 dark:text-yellow-400';
  return 'text-red-600 dark:text-red-400';
};

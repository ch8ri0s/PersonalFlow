// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaEnvelope, FaPhone, FaBuilding } from 'react-icons/fa';
import type { StrategyOption, RelationshipTypeConfig } from './types';

export const STRATEGY_OPTIONS: StrategyOption[] = [
  {
    value: 'merge_all',
    label: 'Keep All',
    description: 'Combine all unique relationships from both entities',
  },
  {
    value: 'keep_primary',
    label: 'Keep Primary Only',
    description: 'Keep only relationships from the primary entity',
  },
  {
    value: 'manual',
    label: 'Choose Manually',
    description: 'Select specific relationships to keep',
  },
];

export const RELATIONSHIP_TYPES: RelationshipTypeConfig[] = [
  {
    key: 'emails',
    label: 'Email Addresses',
    icon: <FaEnvelope className="h-4 w-4" />,
    defaultStrategy: 'merge_all',
  },
  {
    key: 'phones',
    label: 'Phone Numbers',
    icon: <FaPhone className="h-4 w-4" />,
    defaultStrategy: 'merge_all',
  },
  {
    key: 'companies',
    label: 'Companies',
    icon: <FaBuilding className="h-4 w-4" />,
    defaultStrategy: 'keep_primary',
  },
];

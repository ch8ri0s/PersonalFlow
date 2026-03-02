// SPDX-License-Identifier: EUPL-1.2
import type React from 'react';
import type {
  RelationshipMergeStrategy,
  RelationshipHandling,
} from '../../../../../../contracts/dedup/merge-operations.contract';

export interface StrategyOption {
  value: RelationshipMergeStrategy;
  label: string;
  description: string;
}

export interface RelationshipTypeConfig {
  key: keyof RelationshipHandling;
  label: string;
  icon: React.ReactNode;
  defaultStrategy: RelationshipMergeStrategy;
}

export interface RelationshipCounts {
  primary: number;
  duplicate: number;
}

// SPDX-License-Identifier: EUPL-1.2

/**
 * Tag recommendation from backend intelligence service
 */
export interface TagRecommendation {
  id: string;
  name: string;
  category:
    | 'skill'
    | 'industry'
    | 'role'
    | 'interest'
    | 'location'
    | 'relationship'
    | 'project'
    | 'custom';
  confidence_score: number; // 0-1 scale
  reasoning: {
    source:
      | 'profile_analysis'
      | 'content_analysis'
      | 'network_analysis'
      | 'behavioral_pattern'
      | 'manual_rule';
    evidence: string[];
    related_contacts?: Array<{
      id: string;
      name: string;
      shared_tags: string[];
    }>;
  };
  usage_stats?: {
    total_contacts: number;
    recent_usage: number;
    trend: 'rising' | 'stable' | 'declining';
  };
  suggested_context?: string;
  auto_apply?: boolean;
}

/**
 * Existing tag in the system
 */
export interface ExistingTag {
  id: string;
  name: string;
  category: string;
  usage_count: number;
  color?: string;
  description?: string;
}

/**
 * Tag cluster for organization
 */
export interface TagCluster {
  id: string;
  name: string;
  tags: string[];
  theme: string;
  confidence: number;
}

export type TagTab = 'recommendations' | 'clusters' | 'popular';

export interface TagRecommendationPanelProps {
  contactId?: string;
  companyId?: string;
  context?: 'contact' | 'company' | 'global';
  existingTags?: string[];
  maxRecommendations?: number;
  showClusters?: boolean;
  allowCustomTags?: boolean;
  className?: string;
  onTagSelect?: (tag: string, action: 'add' | 'remove') => void;
  onBulkApply?: (tags: string[]) => void;
  onCreateTag?: (name: string, category: string) => void;
}

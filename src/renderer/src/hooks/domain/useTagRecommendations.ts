// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useState, useCallback, useMemo } from 'react';
import { logger } from '../../utils/logger';
import { contactClient, companyClient, tagClient } from '../../ipc/clients';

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

interface UseTagRecommendationsOptions {
  contactId?: string;
  companyId?: string;
  context: 'contact' | 'company' | 'global';
  existingTags: string[];
  maxRecommendations: number;
  showClusters: boolean;
}

export interface UseTagRecommendationsReturn {
  recommendations: TagRecommendation[];
  filteredRecommendations: TagRecommendation[];
  clusters: TagCluster[];
  popularTags: ExistingTag[];
  selectedTags: string[];
  searchQuery: string;
  filterCategory: string;
  loading: boolean;
  error: string | null;
  customTagInput: string;
  activeTab: TagTab;
  setSearchQuery: (query: string) => void;
  setFilterCategory: (category: string) => void;
  setCustomTagInput: (input: string) => void;
  setActiveTab: (tab: TagTab) => void;
  fetchRecommendations: () => Promise<void>;
  handleTagToggle: (tagName: string) => void;
  handleBulkApply: () => void;
  handleCreateCustomTag: () => void;
}

export function useTagRecommendations(
  options: UseTagRecommendationsOptions,
  callbacks: {
    onTagSelect?: (tag: string, action: 'add' | 'remove') => void;
    onBulkApply?: (tags: string[]) => void;
    onCreateTag?: (name: string, category: string) => void;
  }
): UseTagRecommendationsReturn {
  const {
    contactId,
    companyId,
    context,
    existingTags,
    maxRecommendations,
    showClusters,
  } = options;

  const { onTagSelect, onBulkApply, onCreateTag } = callbacks;

  const [recommendations, setRecommendations] = useState<TagRecommendation[]>(
    []
  );
  const [clusters, setClusters] = useState<TagCluster[]>([]);
  const [popularTags, setPopularTags] = useState<ExistingTag[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>(existingTags);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customTagInput, setCustomTagInput] = useState('');
  const [activeTab, setActiveTab] = useState<TagTab>('recommendations');

  // P-11: Stabilize array dep to prevent infinite re-render loops
  const existingTagsKey = JSON.stringify(existingTags);

  // P-13: Sync selectedTags when existingTags prop changes
  useEffect(() => {
    setSelectedTags(existingTags);
  }, [existingTagsKey]); // eslint-disable-line react-hooks/exhaustive-deps -- existingTags stabilized via existingTagsKey

  const fetchRecommendations = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      logger.info('Fetching tag recommendations', {
        contactId,
        companyId,
        context,
        existingTags,
      });

      if (context === 'contact' && contactId) {
        const result = await (contactClient as any).autoTag({
          contactId,
          exclude_existing: true,
          max_suggestions: maxRecommendations,
        });

        if (result.success) {
          setRecommendations(result.data?.suggestions || []);
        }
      } else if (context === 'company' && companyId) {
        const result = await (companyClient as any).autoTagContacts({
          companyId,
          return_suggestions: true,
          max_suggestions: maxRecommendations,
        });

        if (result.success) {
          setRecommendations(result.data?.tag_suggestions || []);
        }
      }

      if (showClusters) {
        const clusterResult = await (tagClient as any).getClusters({
          contact_id: contactId,
          company_id: companyId,
        });

        if (clusterResult.success) {
          setClusters(clusterResult.data?.clusters || []);
        }
      }

      const popularResult = (await tagClient.list({
        sort_by: 'usage_count',
        limit: 50,
      })) as any;

      if (popularResult.success) {
        setPopularTags(popularResult.data?.tags || []);
      }
    } catch (err) {
      logger.error('Failed to fetch tag recommendations', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- existingTags stabilized via existingTagsKey
  }, [
    contactId,
    companyId,
    context,
    existingTagsKey,
    maxRecommendations,
    showClusters,
  ]);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  const filteredRecommendations = useMemo(() => {
    return recommendations
      .filter((rec) => {
        const matchesSearch =
          !searchQuery ||
          rec.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          rec.reasoning.evidence.some((e) =>
            e.toLowerCase().includes(searchQuery.toLowerCase())
          );

        const matchesCategory =
          filterCategory === 'all' || rec.category === filterCategory;

        const notAlreadySelected = !selectedTags.includes(rec.name);

        return matchesSearch && matchesCategory && notAlreadySelected;
      })
      .sort((a, b) => b.confidence_score - a.confidence_score);
  }, [recommendations, searchQuery, filterCategory, selectedTags]);

  const handleTagToggle = useCallback(
    (tagName: string) => {
      const isSelected = selectedTags.includes(tagName);
      const newSelectedTags = isSelected
        ? selectedTags.filter((t) => t !== tagName)
        : [...selectedTags, tagName];

      setSelectedTags(newSelectedTags);
      onTagSelect?.(tagName, isSelected ? 'remove' : 'add');
    },
    [selectedTags, onTagSelect]
  );

  const handleBulkApply = useCallback(() => {
    if (onBulkApply) {
      const newTags = selectedTags.filter((tag) => !existingTags.includes(tag));
      onBulkApply(newTags);
    }
  }, [selectedTags, existingTags, onBulkApply]);

  const handleCreateCustomTag = useCallback(() => {
    if (customTagInput.trim() && onCreateTag) {
      const trimmed = customTagInput.trim();
      onCreateTag(trimmed, 'custom');
      setCustomTagInput('');
      handleTagToggle(trimmed);
    }
  }, [customTagInput, onCreateTag, handleTagToggle]);

  return {
    recommendations,
    filteredRecommendations,
    clusters,
    popularTags,
    selectedTags,
    searchQuery,
    filterCategory,
    loading,
    error,
    customTagInput,
    activeTab,
    setSearchQuery,
    setFilterCategory,
    setCustomTagInput,
    setActiveTab,
    fetchRecommendations,
    handleTagToggle,
    handleBulkApply,
    handleCreateCustomTag,
  };
}

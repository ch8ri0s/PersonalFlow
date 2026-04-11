// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  Input,
  ScrollArea,
  Progress,
} from '../ui';
import {
  Tags,
  Sparkles,
  Plus,
  X,
  Check,
  Search,
  Filter,
  TrendingUp,
  Users,
  Building,
  Target,
  Brain,
} from 'lucide-react';
import { logger } from '../../utils/logger';
import { LoadingSpinner } from '../LoadingSpinner';
import { contactClient, companyClient, tagClient } from '../../ipc/clients';

/**
 * Tag recommendation from backend intelligence service
 */
interface TagRecommendation {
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
  suggested_context?: string; // When/why to use this tag
  auto_apply?: boolean; // Whether this can be auto-applied
}

/**
 * Existing tag in the system
 */
interface ExistingTag {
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
interface TagCluster {
  id: string;
  name: string;
  tags: string[];
  theme: string;
  confidence: number;
}

interface TagRecommendationPanelProps {
  contactId?: string; // Recommendations for specific contact
  companyId?: string; // Recommendations for company
  context?: 'contact' | 'company' | 'global'; // Context for recommendations
  existingTags?: string[]; // Tags already applied
  maxRecommendations?: number;
  showClusters?: boolean; // Show tag clustering analysis
  allowCustomTags?: boolean;
  className?: string;
  onTagSelect?: (tag: string, action: 'add' | 'remove') => void;
  onBulkApply?: (tags: string[]) => void;
  onCreateTag?: (name: string, category: string) => void;
}

export const TagRecommendationPanel: React.FC<TagRecommendationPanelProps> = ({
  contactId,
  companyId,
  context = 'contact',
  existingTags = [],
  maxRecommendations = 20,
  showClusters = false,
  allowCustomTags = true,
  className,
  onTagSelect,
  onBulkApply,
  onCreateTag,
}) => {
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
  const [activeTab, setActiveTab] = useState<
    'recommendations' | 'clusters' | 'popular'
  >('recommendations');

  // Fetch tag recommendations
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

      // Get tag recommendations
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

      // Get tag clusters if enabled
      if (showClusters) {
        const clusterResult = await (tagClient as any).getClusters({
          contact_id: contactId,
          company_id: companyId,
        });

        if (clusterResult.success) {
          setClusters(clusterResult.data?.clusters || []);
        }
      }

      // Get popular tags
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
  }, [
    contactId,
    companyId,
    context,
    existingTags,
    maxRecommendations,
    showClusters,
  ]);

  // Initial data load
  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  // Filter recommendations based on search and category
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

  // Handle tag selection
  const handleTagToggle = useCallback(
    (tagName: string) => {
      const isSelected = selectedTags.includes(tagName);
      const newSelectedTags = isSelected
        ? selectedTags.filter((t) => t !== tagName)
        : [...selectedTags, tagName];

      setSelectedTags(newSelectedTags);

      if (onTagSelect) {
        onTagSelect(tagName, isSelected ? 'remove' : 'add');
      }
    },
    [selectedTags, onTagSelect]
  );

  // Handle bulk apply
  const handleBulkApply = useCallback(() => {
    if (onBulkApply) {
      const newTags = selectedTags.filter((tag) => !existingTags.includes(tag));
      onBulkApply(newTags);
    }
  }, [selectedTags, existingTags, onBulkApply]);

  // Handle custom tag creation
  const handleCreateCustomTag = useCallback(() => {
    if (customTagInput.trim() && onCreateTag) {
      onCreateTag(customTagInput.trim(), 'custom');
      setCustomTagInput('');
      handleTagToggle(customTagInput.trim());
    }
  }, [customTagInput, onCreateTag, handleTagToggle]);

  // Get category icon
  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'skill':
        return <Target className="h-3 w-3" />;
      case 'industry':
        return <Building className="h-3 w-3" />;
      case 'role':
        return <Users className="h-3 w-3" />;
      case 'relationship':
        return <Users className="h-3 w-3" />;
      default:
        return <Tags className="h-3 w-3" />;
    }
  };

  // Get confidence color
  const getConfidenceColor = (score: number) => {
    if (score >= 0.8) return 'bg-success-100 text-success-800';
    if (score >= 0.6) return 'bg-info-100 text-info-700';
    if (score >= 0.4) return 'bg-warning-100 text-warning-800';
    return 'bg-gray-100 text-gray-600';
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            Smart Tagging
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-64">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              Analyzing content for tag suggestions...
            </p>
            <Progress value={40} className="w-48" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-error-600">
            <Tags className="h-5 w-5" />
            Tagging Error
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchRecommendations} variant="outline">
            Retry Analysis
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="space-y-4">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            Smart Tagging Suggestions
          </CardTitle>
          <Button onClick={fetchRecommendations} variant="outline" size="sm">
            <Brain className="h-4 w-4 mr-2" />
            Re-analyze
          </Button>
        </div>

        {/* Selected Tags Summary */}
        {selectedTags.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                Selected Tags ({selectedTags.length})
              </span>
              {onBulkApply && (
                <Button size="sm" onClick={handleBulkApply}>
                  <Plus className="h-4 w-4 mr-2" />
                  Apply All
                </Button>
              )}
            </div>
            <div className="flex gap-1 flex-wrap">
              {selectedTags.slice(0, 10).map((tag) => (
                <Badge
                  key={tag}
                  variant="default"
                  className="cursor-pointer hover:bg-primary/80"
                  onClick={() => handleTagToggle(tag)}
                >
                  {tag}
                  <X className="h-3 w-3 ml-1" />
                </Badge>
              ))}
              {selectedTags.length > 10 && (
                <Badge variant="outline">
                  +{selectedTags.length - 10} more
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Search and Filters */}
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search tags..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-3 py-2 border border-transparent rounded-md bg-transparent text-sm focus:outline-none focus:bg-[var(--surface-subtle)]"
            >
              <option value="all">All Categories</option>
              <option value="skill">Skills</option>
              <option value="industry">Industry</option>
              <option value="role">Role</option>
              <option value="interest">Interest</option>
              <option value="relationship">Relationship</option>
            </select>
          </div>

          {/* Custom Tag Creation */}
          {allowCustomTags && (
            <div className="flex gap-2">
              <Input
                placeholder="Create custom tag..."
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleCreateCustomTag()}
              />
              <Button
                onClick={handleCreateCustomTag}
                disabled={!customTagInput.trim()}
                size="sm"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex space-x-1 bg-muted p-1 rounded-lg">
          <Button
            variant={activeTab === 'recommendations' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1"
            onClick={() => setActiveTab('recommendations')}
          >
            <Sparkles className="h-4 w-4 mr-2" />
            AI Suggestions ({filteredRecommendations.length})
          </Button>
          {showClusters && (
            <Button
              variant={activeTab === 'clusters' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('clusters')}
            >
              <Filter className="h-4 w-4 mr-2" />
              Clusters ({clusters.length})
            </Button>
          )}
          <Button
            variant={activeTab === 'popular' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1"
            onClick={() => setActiveTab('popular')}
          >
            <TrendingUp className="h-4 w-4 mr-2" />
            Popular
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className="h-96 px-6 pb-6">
          {activeTab === 'recommendations' ? (
            <div className="space-y-3">
              {filteredRecommendations.length === 0 ? (
                <div className="text-center py-8">
                  <Tags className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">
                    No suggestions available
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    Try adjusting your search or category filter.
                  </p>
                </div>
              ) : (
                filteredRecommendations.map((recommendation) => (
                  <div
                    key={recommendation.id}
                    className="border rounded-lg p-4 space-y-3 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          {getCategoryIcon(recommendation.category)}
                          <span className="font-medium">
                            {recommendation.name}
                          </span>
                        </div>
                        <Badge variant="outline" className="text-xs">
                          {recommendation.category}
                        </Badge>
                        <Badge
                          className={`text-xs ${getConfidenceColor(recommendation.confidence_score)}`}
                        >
                          {(recommendation.confidence_score * 100).toFixed(0)}%
                          confidence
                        </Badge>
                      </div>

                      <Button
                        size="sm"
                        variant={
                          selectedTags.includes(recommendation.name)
                            ? 'default'
                            : 'outline'
                        }
                        onClick={() => handleTagToggle(recommendation.name)}
                      >
                        {selectedTags.includes(recommendation.name) ? (
                          <>
                            <Check className="h-4 w-4 mr-1" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4 mr-1" />
                            Add
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Reasoning */}
                    <div className="space-y-2">
                      <div className="text-sm text-muted-foreground">
                        <strong>Why suggested:</strong>{' '}
                        {recommendation.reasoning.source.replace('_', ' ')}
                      </div>

                      {recommendation.reasoning.evidence.length > 0 && (
                        <div className="text-sm">
                          <strong>Evidence:</strong>
                          <ul className="list-disc list-inside mt-1 space-y-1">
                            {recommendation.reasoning.evidence
                              .slice(0, 2)
                              .map((evidence, idx) => (
                                <li key={idx} className="text-muted-foreground">
                                  {evidence}
                                </li>
                              ))}
                          </ul>
                        </div>
                      )}

                      {recommendation.suggested_context && (
                        <div className="text-sm bg-info-50 p-2 rounded border border-info-200">
                          💡 <strong>Context:</strong>{' '}
                          {recommendation.suggested_context}
                        </div>
                      )}
                    </div>

                    {/* Usage Stats */}
                    {recommendation.usage_stats && (
                      <div className="flex gap-4 text-xs text-muted-foreground border-t pt-2">
                        <span>
                          Used by {recommendation.usage_stats.total_contacts}{' '}
                          contacts
                        </span>
                        {recommendation.usage_stats.trend !== 'stable' && (
                          <span
                            className={
                              recommendation.usage_stats.trend === 'rising'
                                ? 'text-success-600'
                                : 'text-error-600'
                            }
                          >
                            {recommendation.usage_stats.trend === 'rising'
                              ? '↗ Trending up'
                              : '↘ Declining'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Related Contacts */}
                    {recommendation.reasoning.related_contacts &&
                      recommendation.reasoning.related_contacts.length > 0 && (
                        <div>
                          <div className="text-sm font-medium mb-1">
                            Also tagged:
                          </div>
                          <div className="flex gap-1 flex-wrap">
                            {recommendation.reasoning.related_contacts
                              .slice(0, 3)
                              .map((contact) => (
                                <Badge
                                  key={contact.id}
                                  variant="outline"
                                  className="text-xs"
                                >
                                  {contact.name}
                                </Badge>
                              ))}
                            {recommendation.reasoning.related_contacts.length >
                              3 && (
                              <Badge variant="outline" className="text-xs">
                                +
                                {recommendation.reasoning.related_contacts
                                  .length - 3}{' '}
                                more
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}
                  </div>
                ))
              )}
            </div>
          ) : activeTab === 'clusters' ? (
            <div className="space-y-4">
              {clusters.map((cluster) => (
                <div key={cluster.id} className="border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-medium">{cluster.name}</h4>
                    <Badge className={getConfidenceColor(cluster.confidence)}>
                      {(cluster.confidence * 100).toFixed(0)}% related
                    </Badge>
                  </div>

                  <p className="text-sm text-muted-foreground mb-3">
                    {cluster.theme}
                  </p>

                  <div className="flex gap-1 flex-wrap">
                    {cluster.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant={
                          selectedTags.includes(tag) ? 'default' : 'outline'
                        }
                        className="cursor-pointer"
                        onClick={() => handleTagToggle(tag)}
                      >
                        {tag}
                        {selectedTags.includes(tag) && (
                          <Check className="h-3 w-3 ml-1" />
                        )}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Popular Tags Tab */
            <div className="space-y-2">
              {popularTags
                .filter((tag) => !selectedTags.includes(tag.name))
                .slice(0, 50)
                .map((tag) => (
                  <div
                    key={tag.id}
                    className="flex items-center justify-between p-2 border rounded hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {getCategoryIcon(tag.category)}
                      <span className="font-medium">{tag.name}</span>
                      <Badge variant="outline" className="text-xs">
                        {tag.usage_count} contacts
                      </Badge>
                      {tag.description && (
                        <span className="text-sm text-muted-foreground">
                          {tag.description}
                        </span>
                      )}
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleTagToggle(tag.name)}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default TagRecommendationPanel;

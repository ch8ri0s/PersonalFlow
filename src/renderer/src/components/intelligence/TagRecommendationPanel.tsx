// SPDX-License-Identifier: EUPL-1.2
import React, { useMemo } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Button,
  Badge,
  ScrollArea,
  Progress,
} from '../ui';
import {
  Sparkles,
  Plus,
  X,
  Filter,
  TrendingUp,
  Brain,
  Tags,
} from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import { useTranslation } from '../../hooks/useTranslation';
import { useTagRecommendations } from '../../hooks/domain/useTagRecommendations';
import { TagSearchFilters } from './components/TagSearchFilters';
import { RecommendationsTabContent } from './components/RecommendationsTabContent';
import { ClustersTabContent } from './components/ClustersTabContent';
import { PopularTagsTabContent } from './components/PopularTagsTabContent';
import type { TagRecommendationPanelProps } from './TagRecommendationPanel.types';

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
  const { tIntelligence } = useTranslation();

  const callbacks = useMemo(
    () => ({ onTagSelect, onBulkApply, onCreateTag }),
    [onTagSelect, onBulkApply, onCreateTag]
  );

  const {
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
  } = useTagRecommendations(
    {
      contactId,
      companyId,
      context,
      existingTags,
      maxRecommendations,
      showClusters,
    },
    callbacks
  );

  if (loading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            {tIntelligence('tagging.smartTagging')}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center h-64">
          <div className="text-center space-y-4">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              {tIntelligence('tagging.analyzing')}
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
            {tIntelligence('tagging.error')}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button onClick={fetchRecommendations} variant="outline">
            {tIntelligence('tagging.retryAnalysis')}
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
            {tIntelligence('tagging.smartSuggestions')}
          </CardTitle>
          <Button onClick={fetchRecommendations} variant="outline" size="sm">
            <Brain className="h-4 w-4 mr-2" />
            {tIntelligence('tagging.reanalyze')}
          </Button>
        </div>

        {/* Selected Tags Summary */}
        {selectedTags.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                {tIntelligence('tagging.selectedCount', {
                  count: selectedTags.length,
                })}
              </span>
              {onBulkApply && (
                <Button size="sm" onClick={handleBulkApply}>
                  <Plus className="h-4 w-4 mr-2" />
                  {tIntelligence('tagging.applyAll')}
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
                  {tIntelligence('tagging.moreCount', {
                    count: selectedTags.length - 10,
                  })}
                </Badge>
              )}
            </div>
          </div>
        )}

        <TagSearchFilters
          searchQuery={searchQuery}
          filterCategory={filterCategory}
          customTagInput={customTagInput}
          allowCustomTags={allowCustomTags}
          onSearchChange={setSearchQuery}
          onFilterChange={setFilterCategory}
          onCustomTagInputChange={setCustomTagInput}
          onCreateCustomTag={handleCreateCustomTag}
        />

        {/* Tab Navigation */}
        <div className="flex space-x-1 bg-muted p-1 rounded-lg">
          <Button
            variant={activeTab === 'recommendations' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1"
            onClick={() => setActiveTab('recommendations')}
          >
            <Sparkles className="h-4 w-4 mr-2" />
            {tIntelligence('tagging.aiSuggestions', {
              count: filteredRecommendations.length,
            })}
          </Button>
          {showClusters && (
            <Button
              variant={activeTab === 'clusters' ? 'default' : 'ghost'}
              size="sm"
              className="flex-1"
              onClick={() => setActiveTab('clusters')}
            >
              <Filter className="h-4 w-4 mr-2" />
              {tIntelligence('tagging.clusters', { count: clusters.length })}
            </Button>
          )}
          <Button
            variant={activeTab === 'popular' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1"
            onClick={() => setActiveTab('popular')}
          >
            <TrendingUp className="h-4 w-4 mr-2" />
            {tIntelligence('tagging.popular')}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <ScrollArea className="h-96 px-6 pb-6">
          {activeTab === 'recommendations' && (
            <RecommendationsTabContent
              recommendations={filteredRecommendations}
              selectedTags={selectedTags}
              onTagToggle={handleTagToggle}
            />
          )}
          {activeTab === 'clusters' && (
            <ClustersTabContent
              clusters={clusters}
              selectedTags={selectedTags}
              onTagToggle={handleTagToggle}
            />
          )}
          {activeTab === 'popular' && (
            <PopularTagsTabContent
              popularTags={popularTags}
              selectedTags={selectedTags}
              onTagToggle={handleTagToggle}
            />
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default TagRecommendationPanel;

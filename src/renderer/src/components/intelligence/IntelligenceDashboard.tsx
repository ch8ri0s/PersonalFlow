// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback } from 'react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Button,
  Badge,
} from '../ui';
import {
  Brain,
  Users,
  Network,
  Tags,
  TrendingUp,
  Lightbulb,
  Activity,
  Sparkles,
} from 'lucide-react';
import { logger } from '../../utils/logger';

// Import all intelligence components
import RelationshipMapComponent from './RelationshipMapComponent';
import RelationshipTimelineComponent from './RelationshipTimelineComponent';
import InfluenceScoreWidget from './InfluenceScoreWidget';
import ConnectionRecommendationsPanel from './ConnectionRecommendationsPanel';
import DeduplicationReviewPanel from './DeduplicationReviewPanel';
import TagRecommendationPanel from './TagRecommendationPanel';
import NetworkHealthDashboard from './NetworkHealthDashboard';

/**
 * Comprehensive Intelligence Dashboard that demonstrates the integration
 * of all PersonalFlow AI-powered relationship intelligence components.
 *
 * This component serves as both a functional dashboard and a reference
 * implementation for how to integrate the various intelligence services.
 */
interface IntelligenceDashboardProps {
  contactId?: string; // If provided, shows contact-specific intelligence
  className?: string;
  defaultTab?: string;
  onContactSelect?: (contactId: string) => void;
  onActionTaken?: (action: string, context: any) => void;
}

export const IntelligenceDashboard: React.FC<IntelligenceDashboardProps> = ({
  contactId,
  className,
  defaultTab = 'overview',
  onContactSelect,
  onActionTaken,
}) => {
  const [selectedTab, setSelectedTab] = useState(defaultTab);
  const [selectedContact, setSelectedContact] = useState<string | null>(
    contactId || null
  );
  const [showDeduplication, setShowDeduplication] = useState(false);
  const [duplicateData] = useState<any>(null);

  // Handle contact selection from any component
  const handleContactSelect = useCallback(
    (contactId: string) => {
      setSelectedContact(contactId);
      if (onContactSelect) {
        onContactSelect(contactId);
      }
    },
    [onContactSelect]
  );

  // Handle recommendation actions
  const handleRecommendationAction = useCallback(
    (recommendationId: string, action: string) => {
      if (onActionTaken) {
        onActionTaken(`recommendation_${action}`, { recommendationId, action });
      }
    },
    [onActionTaken]
  );

  // Handle merge decisions from deduplication
  const handleMergeDecision = useCallback(
    (duplicateId: string, decision: any) => {
      logger.debug('Merge decision:', { duplicateId, decision });
      if (onActionTaken) {
        onActionTaken('merge_decision', { duplicateId, decision });
      }
    },
    [onActionTaken]
  );

  // Handle tag selection
  const handleTagSelect = useCallback(
    (tag: string, action: 'add' | 'remove') => {
      if (onActionTaken) {
        onActionTaken(`tag_${action}`, { tag, contactId: selectedContact });
      }
    },
    [onActionTaken, selectedContact]
  );

  // Handle dashboard actions
  const handleDashboardAction = useCallback(
    (action: string, context: any) => {
      if (onActionTaken) {
        onActionTaken(`dashboard_${action}`, context);
      }
    },
    [onActionTaken]
  );

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="h-6 w-6" />
            Relationship Intelligence Dashboard
            {selectedContact && (
              <Badge variant="secondary" className="ml-2">
                Contact Focus Mode
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
      </Card>

      {/* Main Intelligence Tabs */}
      <Tabs
        value={selectedTab}
        onValueChange={setSelectedTab}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-6">
          <TabsTrigger value="overview" className="flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="network" className="flex items-center gap-2">
            <Network className="h-4 w-4" />
            Network
          </TabsTrigger>
          <TabsTrigger
            value="relationships"
            className="flex items-center gap-2"
          >
            <Users className="h-4 w-4" />
            Relationships
          </TabsTrigger>
          <TabsTrigger
            value="recommendations"
            className="flex items-center gap-2"
          >
            <Lightbulb className="h-4 w-4" />
            Insights
          </TabsTrigger>
          <TabsTrigger value="tagging" className="flex items-center gap-2">
            <Tags className="h-4 w-4" />
            Tagging
          </TabsTrigger>
          <TabsTrigger value="analytics" className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Analytics
          </TabsTrigger>
        </TabsList>

        {/* Overview Tab - Network Health + Key Metrics */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Influence Score Widget (if contact selected) */}
            {selectedContact && (
              <div className="lg:col-span-1">
                <InfluenceScoreWidget
                  contactId={selectedContact}
                  showDetails={true}
                  showComparison={true}
                  onScoreClick={(id, score) => {
                    logger.debug('Influence score clicked:', { id, score });
                    setSelectedTab('relationships');
                  }}
                />
              </div>
            )}

            {/* Network Health Dashboard */}
            <div
              className={selectedContact ? 'lg:col-span-2' : 'lg:col-span-3'}
            >
              <NetworkHealthDashboard
                timeframe="month"
                showRecommendations={true}
                showTrends={true}
                onActionClick={handleDashboardAction}
                onContactSegmentClick={(segment, filters) => {
                  logger.debug('Segment clicked:', { segment, filters });
                  // Could filter contacts based on segment
                }}
              />
            </div>
          </div>

          {/* Quick Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5" />
                Quick Intelligence Actions
              </CardTitle>
            </CardHeader>
            <CardContent className="flex gap-4">
              <Button
                onClick={() => setSelectedTab('network')}
                variant="outline"
              >
                <Network className="h-4 w-4 mr-2" />
                Analyze Network
              </Button>
              <Button
                onClick={() => setSelectedTab('recommendations')}
                variant="outline"
              >
                <Lightbulb className="h-4 w-4 mr-2" />
                Get Recommendations
              </Button>
              <Button
                onClick={() => setSelectedTab('tagging')}
                variant="outline"
              >
                <Tags className="h-4 w-4 mr-2" />
                Smart Tagging
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Network Tab - Relationship Map */}
        <TabsContent value="network" className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Main Network Visualization */}
            <div className="xl:col-span-2">
              <RelationshipMapComponent
                contactId={selectedContact || undefined}
                width={800}
                height={600}
                depth={2}
                includeCompanies={true}
                minStrength={0.1}
                onContactSelect={handleContactSelect}
                onRelationshipUpdate={() => {
                  // Refresh network data
                  logger.debug('Network updated');
                }}
              />
            </div>

            {/* Influence Metrics Sidebar */}
            <div className="space-y-4">
              {selectedContact && (
                <InfluenceScoreWidget
                  contactId={selectedContact}
                  compact={false}
                  showDetails={true}
                  showComparison={true}
                  onScoreClick={() => setSelectedTab('relationships')}
                />
              )}

              {/* Network Actions */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Network Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Button size="sm" variant="outline" className="w-full">
                    Export Network Data
                  </Button>
                  <Button size="sm" variant="outline" className="w-full">
                    Find Bridge Contacts
                  </Button>
                  <Button size="sm" variant="outline" className="w-full">
                    Analyze Clusters
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* Relationships Tab - Timeline + Details */}
        <TabsContent value="relationships" className="space-y-6">
          {selectedContact ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Interaction Timeline */}
              <div>
                <RelationshipTimelineComponent
                  contactId={selectedContact}
                  height={500}
                  onInteractionClick={(interaction) => {
                    logger.debug('Interaction clicked:', { interaction });
                    // Could show interaction details modal
                  }}
                  onTimelineUpdate={() => {
                    logger.debug('Timeline updated');
                  }}
                />
              </div>

              {/* Influence Details */}
              <div>
                <InfluenceScoreWidget
                  contactId={selectedContact}
                  showDetails={true}
                  showComparison={true}
                />
              </div>
            </div>
          ) : (
            <Card>
              <CardContent className="text-center py-12">
                <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-medium mb-2">Select a Contact</h3>
                <p className="text-muted-foreground">
                  Choose a contact from the network view to see detailed
                  relationship analysis.
                </p>
                <Button
                  onClick={() => setSelectedTab('network')}
                  className="mt-4"
                  variant="outline"
                >
                  Go to Network View
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Recommendations Tab - AI Insights */}
        <TabsContent value="recommendations" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Connection Recommendations */}
            <ConnectionRecommendationsPanel
              contactId={selectedContact || undefined}
              limit={10}
              showEngagementSuggestions={true}
              onContactSelect={handleContactSelect}
              onRecommendationAction={handleRecommendationAction}
            />

            {/* Additional Intelligence Panels could go here */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Brain className="h-5 w-5" />
                  AI Insights
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 text-center">
                  <div className="text-muted-foreground">
                    More AI-powered insights and recommendations will appear
                    here as they become available.
                  </div>
                  <Button variant="outline" size="sm">
                    Request Analysis
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tagging Tab - Smart Tag Management */}
        <TabsContent value="tagging" className="space-y-6">
          <TagRecommendationPanel
            contactId={selectedContact || undefined}
            context={selectedContact ? 'contact' : 'global'}
            maxRecommendations={20}
            showClusters={true}
            allowCustomTags={true}
            onTagSelect={handleTagSelect}
            onBulkApply={(tags) => {
              logger.debug('Bulk apply tags:', { tags });
              if (onActionTaken) {
                onActionTaken('bulk_tag_apply', {
                  tags,
                  contactId: selectedContact,
                });
              }
            }}
            onCreateTag={(name, category) => {
              logger.debug('Create tag:', { name, category });
              if (onActionTaken) {
                onActionTaken('create_tag', { name, category });
              }
            }}
          />
        </TabsContent>

        {/* Analytics Tab - Comprehensive Dashboard */}
        <TabsContent value="analytics" className="space-y-6">
          <NetworkHealthDashboard
            timeframe="quarter"
            showRecommendations={true}
            showTrends={true}
            onActionClick={handleDashboardAction}
            onContactSegmentClick={(segment, filters) => {
              logger.debug('Contact segment clicked:', { segment, filters });
              // Could navigate to filtered contact list
            }}
          />
        </TabsContent>
      </Tabs>

      {/* Deduplication Modal (conditionally shown) */}
      {showDeduplication && duplicateData && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg max-w-4xl max-h-[90vh] overflow-y-auto">
            <DeduplicationReviewPanel
              newContactData={duplicateData.newContact}
              duplicates={duplicateData.duplicates}
              onDecision={handleMergeDecision}
              onViewContact={handleContactSelect}
              className="m-6"
            />
            <div className="flex justify-end gap-2 p-6 border-t">
              <Button
                variant="outline"
                onClick={() => setShowDeduplication(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default IntelligenceDashboard;

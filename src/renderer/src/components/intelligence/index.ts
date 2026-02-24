// SPDX-License-Identifier: EUPL-1.2
/**
 * PersonalFlow Intelligence Components
 *
 * Comprehensive suite of AI-powered relationship intelligence components
 * that integrate with the backend intelligence services.
 */

// Relationship Management Components
export { default as RelationshipMapComponent } from './RelationshipMapComponent';
export { default as RelationshipTimelineComponent } from './RelationshipTimelineComponent';
export { default as InfluenceScoreWidget } from './InfluenceScoreWidget';
export { default as ConnectionRecommendationsPanel } from './ConnectionRecommendationsPanel';

// Contact Workflow Components
export { default as DeduplicationReviewPanel } from './DeduplicationReviewPanel';

// Tagging & Intelligence Components
export { default as TagRecommendationPanel } from './TagRecommendationPanel';

// Analytics & Dashboard Components
export { default as NetworkHealthDashboard } from './NetworkHealthDashboard';

// Component Integration Examples and Usage Notes:
/*

1. RELATIONSHIP MANAGEMENT INTEGRATION:
   - RelationshipMapComponent: Visual network visualization with interactive nodes
   - RelationshipTimelineComponent: Chronological interaction history with smart filtering
   - InfluenceScoreWidget: Real-time influence metrics with benchmarking
   - ConnectionRecommendationsPanel: AI-powered connection suggestions

2. CONTACT WORKFLOW INTEGRATION:
   - DeduplicationReviewPanel: Smart duplicate detection with merge recommendations
   - Integrated with ContactModal for seamless workflow

3. TAGGING & INTELLIGENCE:
   - TagRecommendationPanel: Contextual tag suggestions with confidence scoring
   - Auto-tagging capabilities with manual review options

4. ANALYTICS DASHBOARD:
   - NetworkHealthDashboard: Comprehensive network analysis with actionable insights
   - Multi-tab interface for different views and recommendations

USAGE EXAMPLES:

// Relationship Network Visualization
<RelationshipMapComponent
  contactId="contact-123"
  width={800}
  height={600}
  depth={2}
  onContactSelect={(id) => navigate(`/contacts/${id}`)}
/>

// Interaction Timeline
<RelationshipTimelineComponent
  contactId="contact-123"
  startDate="2024-01-01"
  height={400}
  onInteractionClick={(interaction) => showInteractionDetails(interaction)}
/>

// Influence Score Widget (Compact)
<InfluenceScoreWidget
  contactId="contact-123"
  compact={true}
  showComparison={true}
  onScoreClick={(id, score) => showInfluenceDetails(id, score)}
/>

// Connection Recommendations
<ConnectionRecommendationsPanel
  limit={10}
  showEngagementSuggestions={true}
  onContactSelect={(id) => navigate(`/contacts/${id}`)}
  onRecommendationAction={(id, action) => handleRecommendation(id, action)}
/>

// Deduplication Review
<DeduplicationReviewPanel
  newContactData={formData}
  duplicates={detectedDuplicates}
  onDecision={(id, decision) => handleMergeDecision(id, decision)}
  onViewContact={(id) => showContactDetails(id)}
/>

// Tag Recommendations
<TagRecommendationPanel
  contactId="contact-123"
  context="contact"
  maxRecommendations={15}
  showClusters={true}
  onTagSelect={(tag, action) => handleTagChange(tag, action)}
  onBulkApply={(tags) => applyTags(tags)}
/>

// Network Health Dashboard
<NetworkHealthDashboard
  timeframe="quarter"
  showRecommendations={true}
  showTrends={true}
  onActionClick={(action, context) => executeRecommendedAction(action, context)}
  onContactSegmentClick={(segment, filters) => filterContacts(segment, filters)}
/>

INTEGRATION NOTES:

1. IPC Communication:
   - All components use window.kg.invoke() for backend communication
   - Proper error handling with ServiceResult pattern
   - Loading states and progress indicators

2. State Management:
   - Components manage their own state with hooks
   - Callbacks for parent component integration
   - Real-time updates via IPC events (where applicable)

3. Performance:
   - Lazy loading of complex visualizations
   - Throttled API calls to prevent spam
   - Memory-efficient rendering for large datasets

4. Accessibility:
   - Keyboard navigation support
   - Screen reader compatibility
   - High contrast mode support

5. Responsive Design:
   - Mobile-friendly layouts
   - Adaptive component sizing
   - Touch-friendly interactions

*/

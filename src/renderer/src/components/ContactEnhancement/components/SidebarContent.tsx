// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { RelationshipDiscovery, Relationship } from '../RelationshipDiscovery';
import { LinkedInSearchTab } from './LinkedInSearchTab';
import { BrowserTab } from './BrowserTab';
import { SuggestedUpdatesTab } from './SuggestedUpdatesTab';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface SidebarContentProps {
  activeTab: string;
  confirmationStep: string;
  steps: any[];
  searchInProgress: boolean;
  enhancementInProgress: boolean;
  scrapingProgress: any[];
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onSearch: () => void;
  profileCandidates: any[];
  onSelectProfile: (profile: any) => void;
  selectedProfile: any;
  onManualReset: () => void;
  debugInfo: any;
  contactId: string;
  loading: boolean;
  enhancementResults: EnhancementResult[];
  acceptedFields: Record<string, boolean>;
  rejectedFields: Record<string, boolean>;
  onFieldAccept: (field: string, value: any) => void;
  onFieldReject: (field: string) => void;
  relationships: Relationship[];
  rawAIOutput?: string;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  dataTestId?: string;
}

export const SidebarContent: React.FC<SidebarContentProps> = ({
  activeTab,
  confirmationStep,
  steps,
  searchInProgress,
  enhancementInProgress,
  scrapingProgress,
  searchQuery,
  onSearchQueryChange,
  onSearch,
  profileCandidates,
  onSelectProfile,
  selectedProfile,
  onManualReset,
  debugInfo,
  contactId,
  loading,
  enhancementResults,
  acceptedFields,
  rejectedFields,
  onFieldAccept,
  onFieldReject,
  relationships,
  rawAIOutput,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship,
  dataTestId,
}) => (
  <div
    data-testid={
      dataTestId
        ? `${dataTestId}-content`
        : 'enhanced-enhancement-sidebar-content'
    }
    className="enhancement-sidebar__content"
  >
    {activeTab === 'search' && (
      <LinkedInSearchTab
        confirmationStep={confirmationStep}
        steps={steps}
        searchInProgress={searchInProgress}
        enhancementInProgress={enhancementInProgress}
        scrapingProgress={scrapingProgress}
        searchQuery={searchQuery}
        onSearchQueryChange={onSearchQueryChange}
        onSearch={onSearch}
        profileCandidates={profileCandidates}
        onSelectProfile={onSelectProfile}
        selectedProfile={selectedProfile}
        onManualReset={onManualReset}
        dataTestId={dataTestId}
      />
    )}

    {activeTab === 'browser' && (
      <BrowserTab
        scrapingProgress={scrapingProgress}
        debugInfo={debugInfo}
        enhancementInProgress={enhancementInProgress}
        contactId={contactId}
        onManualReset={onManualReset}
        dataTestId={dataTestId}
      />
    )}

    {activeTab === 'suggested' && !loading && !enhancementInProgress && (
      <SuggestedUpdatesTab
        enhancementResults={enhancementResults}
        acceptedFields={acceptedFields}
        rejectedFields={rejectedFields}
        onFieldAccept={onFieldAccept}
        onFieldReject={onFieldReject}
        data-testid={
          dataTestId
            ? `${dataTestId}-suggested-results`
            : 'enhanced-enhancement-sidebar-suggested-results'
        }
      />
    )}

    {activeTab === 'relationships' && !loading && !enhancementInProgress && (
      <RelationshipDiscovery
        relationships={relationships}
        onViewGraph={onViewGraph}
        onSaveRelationship={onSaveRelationship}
        onIgnoreRelationship={onIgnoreRelationship}
      />
    )}

    {activeTab === 'raw' && !loading && !enhancementInProgress && (
      <div
        data-testid={
          dataTestId
            ? `${dataTestId}-raw-panel`
            : 'enhanced-enhancement-sidebar-raw-panel'
        }
        className="enhancement-sidebar__raw-output"
      >
        <pre
          data-testid={
            dataTestId
              ? `${dataTestId}-raw-output`
              : 'enhanced-enhancement-sidebar-raw-output'
          }
        >
          {rawAIOutput || 'No raw output available.'}
        </pre>
      </div>
    )}
  </div>
);

// SPDX-License-Identifier: EUPL-1.2
 
import React from 'react';
import { SidePanel } from '../../SidePanel/SidePanel';
import { Relationship } from '../RelationshipDiscovery';
import { TabNavigation } from './TabNavigation';
import { SidebarContent } from './SidebarContent';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface EnhancementSidebarLayoutProps {
  open: boolean;
  onClose: () => void;
  title: string;
  activeTab: string;
  onTabChange: (tab: any) => void;
  profileCandidatesCount: number;
  enhancementResultsCount: number;
  relationshipsCount: number;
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
  onAcceptAll: () => void;
  onReject: () => void;
  dataTestId?: string;
}

export const EnhancementSidebarLayout: React.FC<
  EnhancementSidebarLayoutProps
> = ({
  open,
  onClose,
  title,
  activeTab,
  onTabChange,
  profileCandidatesCount,
  enhancementResultsCount,
  relationshipsCount,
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
  onAcceptAll,
  onReject,
  dataTestId,
}) => {
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={title}
      className="enhancement-sidebar enhanced"
      defaultWidth={600}
      persistKey="enhancedEnhancementSidebarWidth"
      data-testid={dataTestId || 'enhanced-enhancement-sidebar'}
    >
      <TabNavigation
        activeTab={activeTab}
        onTabChange={onTabChange}
        profileCandidatesCount={profileCandidatesCount}
        enhancementResultsCount={enhancementResultsCount}
        relationshipsCount={relationshipsCount}
        dataTestId={dataTestId}
      />

      <SidebarContent
        activeTab={activeTab}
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
        debugInfo={debugInfo}
        contactId={contactId}
        loading={loading}
        enhancementResults={enhancementResults}
        acceptedFields={acceptedFields}
        rejectedFields={rejectedFields}
        onFieldAccept={onFieldAccept}
        onFieldReject={onFieldReject}
        relationships={relationships}
        rawAIOutput={rawAIOutput}
        onViewGraph={onViewGraph}
        onSaveRelationship={onSaveRelationship}
        onIgnoreRelationship={onIgnoreRelationship}
        dataTestId={dataTestId}
      />

      <div
        data-testid={
          dataTestId
            ? `${dataTestId}-actions`
            : 'enhanced-enhancement-sidebar-actions'
        }
        className="enhancement-sidebar__actions"
      >
        {!loading &&
          !enhancementInProgress &&
          enhancementResults.length > 0 && (
            <>
              <button
                data-testid={
                  dataTestId
                    ? `${dataTestId}-accept-all-button`
                    : 'enhanced-enhancement-sidebar-accept-all-button'
                }
                className="btn-primary"
                onClick={onAcceptAll}
              >
                Accept All Changes
              </button>
              <button
                data-testid={
                  dataTestId
                    ? `${dataTestId}-reject-all-button`
                    : 'enhanced-enhancement-sidebar-reject-all-button'
                }
                className="btn-secondary"
                onClick={onReject}
              >
                Reject All
              </button>
            </>
          )}
      </div>
    </SidePanel>
  );
};

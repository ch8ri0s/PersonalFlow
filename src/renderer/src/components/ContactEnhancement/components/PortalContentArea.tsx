// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { EnhancementProgress } from '../EnhancementProgress';
import { RelationshipDiscovery, Relationship } from '../RelationshipDiscovery';
import { PortalSuggestedTab } from './PortalSuggestedTab';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface PortalContentAreaProps {
  loading: boolean;
  steps: any[];
  progress: number;
  currentStep: string;
  activeTab: string;
  enhancementResults: EnhancementResult[];
  relationships: Relationship[];
  rawAIOutput?: string;
  colors: Record<string, string>;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  dataTestId?: string;
}

export const PortalContentArea: React.FC<PortalContentAreaProps> = ({
  loading,
  steps,
  progress,
  currentStep,
  activeTab,
  enhancementResults,
  relationships,
  rawAIOutput,
  colors,
  onFieldAccept,
  onFieldReject,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship,
  dataTestId,
}) => (
  <div
    data-testid={dataTestId}
    style={{
      flex: 1,
      overflow: 'auto',
      padding: '20px',
      backgroundColor: colors.background,
    }}
  >
    {loading && (
      <div style={{ marginBottom: '20px' }}>
        <EnhancementProgress
          steps={steps}
          progress={progress}
          currentStep={currentStep}
        />
      </div>
    )}

    {activeTab === 'suggested' && (
      <PortalSuggestedTab
        enhancementResults={enhancementResults}
        onFieldAccept={onFieldAccept}
        onFieldReject={onFieldReject}
        colors={colors}
      />
    )}

    {activeTab === 'relationships' && (
      <RelationshipsTabContent
        relationships={relationships}
        colors={colors}
        onViewGraph={onViewGraph}
        onSaveRelationship={onSaveRelationship}
        onIgnoreRelationship={onIgnoreRelationship}
      />
    )}

    {activeTab === 'raw' && (
      <RawOutputTabContent rawAIOutput={rawAIOutput} colors={colors} />
    )}
  </div>
);

interface RelationshipsTabContentProps {
  relationships: Relationship[];
  colors: Record<string, string>;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
}

const RelationshipsTabContent: React.FC<RelationshipsTabContentProps> = ({
  relationships,
  colors,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship,
}) => (
  <>
    <h3
      style={{
        fontSize: '16px',
        fontWeight: 600,
        marginBottom: '16px',
        color: colors.foreground,
      }}
    >
      Discovered Relationships
    </h3>
    {relationships.length === 0 ? (
      <div
        style={{
          textAlign: 'center',
          padding: '40px 20px',
          color: colors.mutedForeground,
        }}
      >
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🔗</div>
        <p>No relationships found yet.</p>
        <p style={{ fontSize: '14px', marginTop: '8px' }}>
          AI is analyzing your network...
        </p>
      </div>
    ) : (
      <RelationshipDiscovery
        relationships={relationships}
        onSaveRelationship={onSaveRelationship}
        onIgnoreRelationship={onIgnoreRelationship}
        onViewGraph={onViewGraph}
      />
    )}
  </>
);

interface RawOutputTabContentProps {
  rawAIOutput?: string;
  colors: Record<string, string>;
}

const RawOutputTabContent: React.FC<RawOutputTabContentProps> = ({
  rawAIOutput,
  colors,
}) => (
  <>
    <h3
      style={{
        fontSize: '16px',
        fontWeight: 600,
        marginBottom: '16px',
        color: colors.foreground,
      }}
    >
      Raw AI Output
    </h3>
    {rawAIOutput ? (
      <pre
        style={{
          backgroundColor: colors.muted,
          padding: '16px',
          borderRadius: '8px',
          fontSize: '12px',
          lineHeight: '1.5',
          overflow: 'auto',
          color: colors.foreground,
          fontFamily: 'monospace',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {rawAIOutput}
      </pre>
    ) : (
      <div
        style={{
          textAlign: 'center',
          padding: '40px 20px',
          color: colors.mutedForeground,
        }}
      >
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🤖</div>
        <p>No raw output available.</p>
        <p style={{ fontSize: '14px', marginTop: '8px' }}>
          AI processing will show detailed output here.
        </p>
      </div>
    )}
  </>
);

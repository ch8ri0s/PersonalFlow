// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import type { Contact } from '../../types';
import { Relationship } from './RelationshipDiscovery';
import { usePortalDarkMode } from './hooks/usePortalDarkMode';
import { useSidebarResize } from './hooks/useSidebarResize';
import { useEnhancementProgress } from './hooks/useEnhancementProgress';
import { getOrCreatePortalContainer, getColors } from './utils/portalUtils';
import { PortalHeader } from './components/PortalHeader';
import { PortalTabs } from './components/PortalTabs';
import { PortalFooter } from './components/PortalFooter';
import { PortalContentArea } from './components/PortalContentArea';

interface EnhancementResult {
  field: string;
  oldValue: string | null;
  newValue: string | null;
  confidence: number;
}

interface EnhancementSidebarProps {
  open: boolean;
  onClose: () => void;
  contact: Contact;
  enrichedContact?: Contact;
  enhancementResults?: EnhancementResult[];
  relationships?: Relationship[];
  rawAIOutput?: string;
  loading?: boolean;
  currentStep?: string;
  progress?: number;
  onAccept: (enriched: Contact) => void;
  onReject: () => void;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  'data-testid'?: string;
}

export const EnhancementSidebar: React.FC<EnhancementSidebarProps> = ({
  open,
  onClose,
  contact: _contact,
  enrichedContact,
  enhancementResults = [],
  relationships = [],
  rawAIOutput,
  loading = false,
  currentStep = 'initialize',
  progress = 0,
  onAccept,
  onReject,
  onFieldAccept,
  onFieldReject,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship,
  'data-testid': dataTestId,
}) => {
  const [activeTab, setActiveTab] = useState<
    'suggested' | 'relationships' | 'raw'
  >('suggested');

  const isDarkMode = usePortalDarkMode();
  const resize = useSidebarResize(450);
  const steps = useEnhancementProgress(loading, currentStep);
  const colors = getColors();

  if (!open) return null;

  const container = getOrCreatePortalContainer();
  container.style.width = `${resize.sidebarWidth}px`;
  container.style.pointerEvents = 'auto';

  return ReactDOM.createPortal(
    <>
      <ResizeHandle resize={resize} colors={colors} dataTestId={dataTestId} />
      <MainContent
        isDarkMode={isDarkMode}
        colors={colors}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        loading={loading}
        steps={steps}
        progress={progress}
        currentStep={currentStep}
        enhancementResults={enhancementResults}
        relationships={relationships}
        rawAIOutput={rawAIOutput}
        enrichedContact={enrichedContact}
        onClose={onClose}
        onAccept={onAccept}
        onReject={onReject}
        onFieldAccept={onFieldAccept}
        onFieldReject={onFieldReject}
        onViewGraph={onViewGraph}
        onSaveRelationship={onSaveRelationship}
        onIgnoreRelationship={onIgnoreRelationship}
        dataTestId={dataTestId}
      />
    </>,
    container
  );
};

interface ResizeHandleProps {
  resize: ReturnType<typeof useSidebarResize>;
  colors: Record<string, string>;
  dataTestId?: string;
}

const ResizeHandle: React.FC<ResizeHandleProps> = ({
  resize,
  colors,
  dataTestId,
}) => (
  <div
    data-testid={dataTestId ? `${dataTestId}-resize-handle` : undefined}
    ref={resize.resizeRef}
    style={{
      position: 'absolute',
      left: '-4px',
      top: 0,
      bottom: 0,
      width: '4px',
      cursor: 'ew-resize',
      backgroundColor: resize.isResizing
        ? colors.primary
        : `${colors.primary}80`,
      zIndex: 100,
      borderLeft: `1px solid ${colors.border}`,
    }}
    onMouseDown={resize.handleMouseDown}
  />
);

interface MainContentProps {
  isDarkMode: boolean;
  colors: Record<string, string>;
  activeTab: 'suggested' | 'relationships' | 'raw';
  setActiveTab: (tab: 'suggested' | 'relationships' | 'raw') => void;
  loading: boolean;
  steps: any[];
  progress: number;
  currentStep: string;
  enhancementResults: EnhancementResult[];
  relationships: Relationship[];
  rawAIOutput?: string;
  enrichedContact?: Contact;
  onClose: () => void;
  onAccept: (contact: Contact) => void;
  onReject: () => void;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  onViewGraph?: () => void;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  dataTestId?: string;
}

const MainContent: React.FC<MainContentProps> = ({
  isDarkMode,
  colors,
  activeTab,
  setActiveTab,
  loading,
  steps,
  progress,
  currentStep,
  enhancementResults,
  relationships,
  rawAIOutput,
  enrichedContact,
  onClose,
  onAccept,
  onReject,
  onFieldAccept,
  onFieldReject,
  onViewGraph,
  onSaveRelationship,
  onIgnoreRelationship,
  dataTestId,
}) => (
  <div
    data-testid={dataTestId || 'enhancement-sidebar-portal'}
    className="enhancement-sidebar__panel"
    style={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: colors.background,
      color: colors.foreground,
      borderLeft: `1px solid ${colors.border}`,
      boxShadow: isDarkMode
        ? '0 10px 15px -3px rgba(0, 0, 0, 0.5)'
        : '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
    }}
  >
    <PortalHeader
      onClose={onClose}
      colors={colors}
      data-testid={dataTestId ? `${dataTestId}-header` : undefined}
    />

    <PortalTabs
      activeTab={activeTab}
      onTabChange={setActiveTab}
      colors={colors}
      data-testid={dataTestId ? `${dataTestId}-tabs` : undefined}
    />

    <PortalContentArea
      loading={loading}
      steps={steps}
      progress={progress}
      currentStep={currentStep}
      activeTab={activeTab}
      enhancementResults={enhancementResults}
      relationships={relationships}
      rawAIOutput={rawAIOutput}
      colors={colors}
      onFieldAccept={onFieldAccept}
      onFieldReject={onFieldReject}
      onViewGraph={onViewGraph}
      onSaveRelationship={onSaveRelationship}
      onIgnoreRelationship={onIgnoreRelationship}
      dataTestId={dataTestId ? `${dataTestId}-content` : undefined}
    />

    <PortalFooter
      enrichedContact={enrichedContact}
      onAccept={onAccept}
      onReject={onReject}
      colors={colors}
      data-testid={dataTestId ? `${dataTestId}-footer` : undefined}
    />
  </div>
);

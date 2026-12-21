// SPDX-License-Identifier: EUPL-1.2
/**
 * NodeDetailOverlay - Compact floating entity detail card
 *
 * Shows entity info when a node is clicked in graph mode.
 * Includes "Open in Classic" button to switch modes.
 */

import React, { useState, useEffect } from 'react';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  X,
  ExternalLink,
  Mail,
  Phone,
  Building2,
  Briefcase,
  Globe,
  Tag,
} from 'lucide-react';
import { useUIStore } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { ENTITY_COLORS } from '../../components/RelationshipGraph/GraphLegend';
import { Button } from '../../ui';
import { entityDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import { isOwnedIdentifierType } from '../../hooks/domain/graphOwnerContact';
import { fetchCardExtras } from './nodeDetailFetchers';
import { NodeDetailMemberList } from './NodeDetailMemberList';
import type { ContactSummary } from './NodeDetailMemberList';

interface EntityData {
  id: string;
  name: string;
  entityType: string;
  /** Raw entity rows (Tag, Meeting, …) carry `type`; hydrated contact/company
   * responses carry `entityType`. Normalized into `entityType` on fetch. */
  type?: string;
  properties?: Record<string, string>;
  observations?: Array<{
    id: string;
    attribute: string;
    value: string;
  }>;
  // Transformed contact shape (camelCase)
  displayName?: string;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  company?: string;
  email?: string;
  phone?: string;
  // Transformed company shape (camelCase)
  industry?: string;
  website?: string;
  domain?: string;
  sector?: string;
}

interface NodeDetailOverlayProps {
  entityId: string;
  /**
   * Entity type of the clicked graph node (from the node's own attributes,
   * via the store). Hydrated Company responses carry no `entityType` and
   * their `type` field is a BUSINESS field (company category, often null) —
   * shape-sniffing the response misresolves every Company to 'Contact', so
   * the caller's known type must win when provided.
   */
  knownEntityType?: string | null;
  /** Hop focus to a listed member (Story 61.4). */
  onFocusMember?: (contactId: string) => void;
  /** Post-`nodeReducer` visibility probe for the member list (Story 61.4). */
  isMemberVisible?: (contactId: string) => boolean;
  /** Re-render signal for the ref-pulled probe (Story 61.4). */
  graphRevision?: number;
}

/** Extract a property value from entity properties, direct fields, or observations */
function getProp(entity: EntityData, key: string): string | undefined {
  // Check direct camelCase fields first (transformed entity shape)
  const entityRecord = entity as unknown as Record<string, unknown>;
  const directVal = Object.hasOwn(entityRecord, key)
    ? // eslint-disable-next-line security/detect-object-injection
      entityRecord[key]
    : undefined;
  if (directVal != null && directVal !== '') return String(directVal);

  // Check properties bag (raw entity shape)
  const props = entity.properties ?? {};
  if (Object.hasOwn(props, key)) {
    const val = props[key as keyof typeof props];
    if (val) return String(val);
  }
  return entity.observations?.find((o) => o.attribute === key)?.value;
}

type InfoRow = { icon: React.ReactNode; label: string; value: string };

/** Helper to conditionally push a row */
function pushRow(
  rows: InfoRow[],
  icon: React.ReactNode,
  label: string,
  value: string | undefined
): void {
  if (value) rows.push({ icon, label, value });
}

/** Build info rows for a contact entity */
function getContactRows(entity: EntityData): InfoRow[] {
  const rows: InfoRow[] = [];
  pushRow(
    rows,
    <Briefcase size={13} />,
    'Job',
    getProp(entity, 'jobTitle') || getProp(entity, 'job_title')
  );
  pushRow(rows, <Building2 size={13} />, 'Company', getProp(entity, 'company'));
  pushRow(rows, <Mail size={13} />, 'Email', getProp(entity, 'email'));
  pushRow(rows, <Phone size={13} />, 'Phone', getProp(entity, 'phone'));
  const bio = getProp(entity, 'bio');
  if (bio) {
    rows.push({
      icon: <Tag size={13} />,
      label: 'Bio',
      value: bio.length > 80 ? bio.slice(0, 80) + '...' : bio,
    });
  }
  return rows;
}

/** Build info rows for a company entity */
function getCompanyRows(entity: EntityData): InfoRow[] {
  const rows: InfoRow[] = [];
  pushRow(
    rows,
    <Building2 size={13} />,
    'Industry',
    getProp(entity, 'industry')
  );
  pushRow(rows, <Briefcase size={13} />, 'Sector', getProp(entity, 'sector'));
  pushRow(rows, <Globe size={13} />, 'Domain', getProp(entity, 'domain'));
  pushRow(rows, <Globe size={13} />, 'Website', getProp(entity, 'website'));
  return rows;
}

/** Build info rows for a tag entity */
function getTagRows(entity: EntityData): InfoRow[] {
  const rows: InfoRow[] = [];
  pushRow(
    rows,
    <Tag size={13} />,
    'Description',
    getProp(entity, 'description')
  );
  return rows;
}

/**
 * Build info rows based on entity type. Members are NOT an info row any more:
 * the flattened "N — a, b, c +M" string was unclickable, so Company and Tag
 * members render through `NodeDetailMemberList` instead (Story 61.4).
 */
function getInfoRows(entity: EntityData, resolvedType: string): InfoRow[] {
  const type = resolvedType.toLowerCase();
  if (type === 'contact') return getContactRows(entity);
  if (type === 'company') return getCompanyRows(entity);
  if (type === 'tag') return getTagRows(entity);
  return [];
}

/** Entity types whose detail card lists member contacts. */
const MEMBER_LIST_TYPES = new Set(['company', 'tag']);

/** Content area rendered after entity loads (or fails to load). */
const NodeDetailContent: React.FC<{
  entity: EntityData | null;
  infoRows: InfoRow[];
  /** Rendered below the info rows for Company / Tag cards (Story 61.4). */
  memberList?: React.ReactNode;
  onOpenInClassic: () => void;
  notFoundLabel: string;
  openInClassicLabel: string;
  showOpenInClassic: boolean;
}> = ({
  entity,
  infoRows,
  memberList,
  onOpenInClassic,
  notFoundLabel,
  openInClassicLabel,
  showOpenInClassic,
}) => {
  const footer = showOpenInClassic ? (
    <div className="px-3 py-2 border-t border-border">
      <Button
        variant="ghost"
        size="sm"
        onClick={onOpenInClassic}
        className="w-full gap-1.5 h-7 text-xs"
        data-testid="open-in-classic-button"
      >
        <ExternalLink size={12} />
        {openInClassicLabel}
      </Button>
    </div>
  ) : null;

  if (!entity) {
    return (
      <>
        <div className="px-3 py-3 text-xs text-muted-foreground text-center">
          {notFoundLabel}
        </div>
        {footer}
      </>
    );
  }

  // A Company with no other properties still has a card worth showing when it
  // carries a member list — so "nothing to show" must consider both.
  const hasContent = infoRows.length > 0 || memberList != null;

  return (
    <>
      {infoRows.length > 0 && (
        <div className="px-3 py-2.5 space-y-1.5">
          {infoRows.map((row) => (
            <div key={row.label} className="flex items-start gap-2 text-xs">
              <span className="text-muted-foreground mt-0.5 shrink-0">
                {row.icon}
              </span>
              <span className="text-foreground break-words">{row.value}</span>
            </div>
          ))}
        </div>
      )}
      {memberList}
      {!hasContent && (
        <div className="px-3 py-3 text-xs text-muted-foreground">
          {notFoundLabel}
        </div>
      )}
      {footer}
    </>
  );
};

export const NodeDetailOverlay: React.FC<NodeDetailOverlayProps> = ({
  entityId,
  knownEntityType,
  onFocusMember,
  isMemberVisible,
  graphRevision,
}) => {
  const { tGraphMode } = useTranslation();
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const [entity, setEntity] = useState<EntityData | null>(null);
  const [companyContacts, setCompanyContacts] = useState<ContactSummary[]>([]);
  /** Owning contact of an Email / Phone entity (DW-244). */
  const [ownerContactId, setOwnerContactId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCompanyContacts([]);
    setOwnerContactId(null);
    // Moving to another node while this one's lookups are in flight must not
    // land the old node's results — an Email's owner would open the wrong
    // contact (DW-244).
    let cancelled = false;

    const fetchEntity = async () => {
      setLoading(true);
      try {
        const result = await entityDirectClient.get({ id: entityId });
        if (cancelled) return;
        if (result?.success && result.data) {
          const data = result.data as EntityData;
          // The clicked node's own type (via the store) wins: hydrated
          // Company responses carry no `entityType`, and their `type` is a
          // business field (often null) — sniffing the response shape
          // misresolves Companies to 'Contact'. Fall back to the response
          // fields only when the caller didn't know the type (raw Tag rows
          // carry `type`).
          const resolvedType =
            knownEntityType ?? data.entityType ?? data.type ?? 'Contact';
          setEntity({ ...data, entityType: resolvedType });
          const extras = await fetchCardExtras(entityId, resolvedType);
          if (cancelled) return;
          setCompanyContacts(extras.members);
          setOwnerContactId(extras.ownerContactId);
        } else {
          logger.warn('Entity not found for detail overlay', {
            entityId,
            success: result?.success,
            error: (result as unknown as Record<string, unknown>)?.error,
          });
        }
      } catch (error) {
        logger.error('Failed to fetch entity for detail overlay', { error });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchEntity();
    return () => {
      cancelled = true;
    };
  }, [entityId, knownEntityType]);

  // Story 86.9 (AD-116): the one way to a shell route leaves Graph mode and
  // lands on the entity's page — an Email / Phone lands on its owning
  // contact, never on `/contacts/<identifierId>` (DW-244).
  const handleOpenInClassic = () => {
    const entityType = entity?.entityType?.toLowerCase() || 'contacts';
    if (isOwnedIdentifierType(entityType)) {
      if (ownerContactId !== null) {
        navigateClassic(`/contacts/${ownerContactId}`);
      }
      return;
    }
    const route =
      entityType === 'company'
        ? `/companies/${entityId}`
        : `/contacts/${entityId}`;
    navigateClassic(route);
  };

  const entityType = entity?.entityType || 'Contact';
  const color =
    ENTITY_COLORS[entityType as keyof typeof ENTITY_COLORS] || '#64748b';
  const infoRows = entity ? getInfoRows(entity, entityType) : [];
  const showMemberList =
    entity !== null && MEMBER_LIST_TYPES.has(entityType.toLowerCase());
  // Tags/Meetings/Notes have no classic detail page — "Open in Classic"
  // would land on NotFound, so hide it for those types. Email / Phone open
  // their owner, so only when one resolved (DW-244).
  const canOpenInClassic =
    ['contact', 'company'].includes(entityType.toLowerCase()) ||
    (isOwnedIdentifierType(entityType) && ownerContactId !== null);

  return (
    // A native non-modal <dialog open>: `left-auto h-auto text-foreground`
    // undo the user-agent dialog styles (inset-inline 0, fit-content,
    // CanvasText), so the card keeps its top-right placement.
    // `top-16` parks the card BELOW the graph controls bar (`GraphControls`,
    // `top-3 right-3`, 40px buttons) that shares this corner: at `top-4` the
    // card covered the zoom buttons and the Companies|Tags toggle, so a user
    // could not switch mode with a card open — and how much of the toggle
    // showed past the card's left edge varied with font metrics per OS. The
    // max-height keeps the lowered card's tail reachable on short windows.
    <dialog
      open
      className="absolute top-16 right-4 left-auto h-auto max-h-[calc(100%-5rem)] w-[300px] z-40 bg-background text-foreground border border-border rounded-xl shadow-2xl overflow-y-auto"
      style={{ borderTopColor: color, borderTopWidth: '3px' }}
      aria-label={tGraphMode('nodeDetail.title')}
      tabIndex={-1}
      data-testid="node-detail-overlay"
      // Escape is the graph's one handler (Story 86.10): it does not yield
      // to a graph overlay, and closes this card with the focus and isolation.
      data-graph-overlay=""
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <h3 className="text-sm font-semibold text-foreground truncate">
            {loading ? '...' : entity?.name || 'Unknown'}
          </h3>
          <span
            className="text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0"
            style={{
              backgroundColor: `${color}20`,
              color,
            }}
          >
            {entityType}
          </span>
        </div>
        <button
          type="button"
          onClick={closeNodeDetail}
          className="text-muted-foreground hover:text-foreground shrink-0 ml-2"
          aria-label={tGraphMode('nodeDetail.close')}
          data-testid="node-detail-close"
        >
          <X size={14} />
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-6">
          <LoadingSpinner size="xs" centered={false} />
        </div>
      ) : (
        <NodeDetailContent
          entity={entity}
          infoRows={infoRows}
          memberList={
            showMemberList ? (
              <NodeDetailMemberList
                members={companyContacts}
                onFocusMember={onFocusMember}
                isMemberVisible={isMemberVisible}
                graphRevision={graphRevision}
              />
            ) : undefined
          }
          onOpenInClassic={handleOpenInClassic}
          notFoundLabel={tGraphMode('nodeDetail.notFound')}
          openInClassicLabel={tGraphMode('nodeDetail.openInClassic')}
          showOpenInClassic={canOpenInClassic}
        />
      )}
    </dialog>
  );
};

export default NodeDetailOverlay;

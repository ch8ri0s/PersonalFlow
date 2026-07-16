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
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { ENTITY_COLORS } from '../../components/RelationshipGraph/GraphLegend';
import { Button } from '../../ui';
import {
  entityDirectClient,
  kgRelationClient,
  kgEntityClient,
} from '../../ipc/clients';
import { logger } from '../../utils/logger';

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
}

interface ContactSummary {
  id: string;
  firstName?: string;
  lastName?: string;
}

interface EntityBatchRow {
  id: string;
  // kg:entity:getBatch returns hydrated flat contacts (firstName at top
  // level); tolerate a raw-row properties bag as fallback.
  firstName?: string;
  lastName?: string;
  properties?: {
    first_name?: string;
    last_name?: string;
    firstName?: string;
    lastName?: string;
  };
}

function toContactSummary(row: EntityBatchRow): ContactSummary {
  return {
    id: row.id,
    firstName:
      row.firstName ?? row.properties?.first_name ?? row.properties?.firstName,
    lastName:
      row.lastName ?? row.properties?.last_name ?? row.properties?.lastName,
  };
}

/**
 * Fetch the contacts pointing at an entity: employees for a company
 * (works_at), tagged contacts for a tag (tagged_with) — both relations are
 * stored Contact → entity.
 */
async function fetchRelatedContacts(
  targetId: string,
  relationType: 'works_at' | 'tagged_with'
): Promise<ContactSummary[]> {
  try {
    const relsResult = await kgRelationClient.query({
      to_entity_id: targetId,
      relation_type: relationType,
      limit: 50,
    });
    if (
      !relsResult?.success ||
      !Array.isArray(relsResult.data) ||
      relsResult.data.length === 0
    ) {
      return [];
    }
    // The invoke client deep-camelCases response rows, so the wire key may
    // arrive as either from_entity_id or fromEntityId.
    const contactIds: string[] = relsResult.data
      .map((r) => {
        const row = r as unknown as Record<string, unknown>;
        return (row.from_entity_id ?? row.fromEntityId) as string;
      })
      .filter(Boolean);
    if (contactIds.length === 0) return [];
    const batchResult = await kgEntityClient.getBatch({ ids: contactIds });
    if (batchResult?.success && Array.isArray(batchResult.data)) {
      return (batchResult.data as EntityBatchRow[]).map(toContactSummary);
    }
    return [];
  } catch (relError) {
    logger.warn('Failed to fetch related contacts', { relError });
    return [];
  }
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
function getCompanyRows(
  entity: EntityData,
  contacts: ContactSummary[]
): InfoRow[] {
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
  if (contacts.length > 0) {
    const preview = contacts.slice(0, 3).map((c) => {
      const first = c.firstName ?? '';
      const last = c.lastName ?? '';
      return `${first} ${last}`.trim() || 'Unknown';
    });
    const more = contacts.length > 3 ? ` +${contacts.length - 3}` : '';
    rows.push({
      icon: <Users size={13} />,
      label: 'Contacts',
      value: `${contacts.length} — ${preview.join(', ')}${more}`,
    });
  }
  return rows;
}

/** Build info rows for a tag entity */
function getTagRows(entity: EntityData, contacts: ContactSummary[]): InfoRow[] {
  const rows: InfoRow[] = [];
  pushRow(
    rows,
    <Tag size={13} />,
    'Description',
    getProp(entity, 'description')
  );
  if (contacts.length > 0) {
    const preview = contacts.slice(0, 3).map((c) => {
      const first = c.firstName ?? '';
      const last = c.lastName ?? '';
      return `${first} ${last}`.trim() || 'Unknown';
    });
    const more = contacts.length > 3 ? ` +${contacts.length - 3}` : '';
    rows.push({
      icon: <Users size={13} />,
      label: 'Contacts',
      value: `${contacts.length} — ${preview.join(', ')}${more}`,
    });
  }
  return rows;
}

/** Build info rows based on entity type */
function getInfoRows(
  entity: EntityData,
  resolvedType: string,
  contacts: ContactSummary[]
): InfoRow[] {
  const type = resolvedType.toLowerCase();
  if (type === 'contact') return getContactRows(entity);
  if (type === 'company') return getCompanyRows(entity, contacts);
  if (type === 'tag') return getTagRows(entity, contacts);
  return [];
}

/** Content area rendered after entity loads (or fails to load). */
const NodeDetailContent: React.FC<{
  entity: EntityData | null;
  infoRows: InfoRow[];
  onOpenInClassic: () => void;
  notFoundLabel: string;
  openInClassicLabel: string;
  showOpenInClassic: boolean;
}> = ({
  entity,
  infoRows,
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

  return (
    <>
      {infoRows.length > 0 ? (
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
      ) : (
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
}) => {
  const { tGraphMode } = useTranslation();
  const navigate = useNavigate();
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const switchToClassic = useUIStore((state) => state.switchToClassic);
  const [entity, setEntity] = useState<EntityData | null>(null);
  const [companyContacts, setCompanyContacts] = useState<ContactSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCompanyContacts([]);

    const fetchEntity = async () => {
      setLoading(true);
      try {
        const result = await entityDirectClient.get({ id: entityId });
        if (result?.success && result.data) {
          const data = result.data as EntityData;
          // Hydrated contact/company responses carry `entityType`; raw
          // entity rows (Tag, …) carry `type` — normalize so type-specific
          // rendering and routing work for every node.
          const resolvedType = data.entityType ?? data.type ?? 'Contact';
          setEntity({ ...data, entityType: resolvedType });
          if (resolvedType.toLowerCase() === 'company') {
            setCompanyContacts(
              await fetchRelatedContacts(entityId, 'works_at')
            );
          } else if (resolvedType.toLowerCase() === 'tag') {
            setCompanyContacts(
              await fetchRelatedContacts(entityId, 'tagged_with')
            );
          }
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
        setLoading(false);
      }
    };

    fetchEntity();
  }, [entityId]);

  const handleOpenInClassic = () => {
    switchToClassic();
    const entityType = entity?.entityType?.toLowerCase() || 'contacts';
    const route =
      entityType === 'company'
        ? `/companies/${entityId}`
        : `/contacts/${entityId}`;
    navigate(route);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeNodeDetail();
    }
  };

  const entityType = entity?.entityType || 'Contact';
  const color =
    ENTITY_COLORS[entityType as keyof typeof ENTITY_COLORS] || '#64748b';
  const infoRows = entity
    ? getInfoRows(entity, entityType, companyContacts)
    : [];
  // Tags/Meetings/Notes have no classic detail page — "Open in Classic"
  // would land on NotFound, so hide it for those types.
  const canOpenInClassic = ['contact', 'company', 'email', 'phone'].includes(
    entityType.toLowerCase()
  );

  return (
    <div
      className="absolute top-4 right-4 w-[300px] z-40 bg-background border border-border rounded-xl shadow-2xl overflow-hidden"
      style={{ borderTopColor: color, borderTopWidth: '3px' }}
      role="dialog"
      aria-label={tGraphMode('nodeDetail.title')}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      data-testid="node-detail-overlay"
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
          onClick={closeNodeDetail}
          className="text-muted-foreground hover:text-foreground shrink-0 ml-2"
          aria-label={tGraphMode('nodeDetail.close')}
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
          onOpenInClassic={handleOpenInClassic}
          notFoundLabel={tGraphMode('nodeDetail.notFound')}
          openInClassicLabel={tGraphMode('nodeDetail.openInClassic')}
          showOpenInClassic={canOpenInClassic}
        />
      )}
    </div>
  );
};

export default NodeDetailOverlay;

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
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { ENTITY_COLORS } from '../../components/RelationshipGraph/GraphLegend';
import { Button } from '../../ui';
import { entityDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

interface EntityData {
  id: string;
  name: string;
  entity_type: string;
  properties?: Record<string, string>;
  observations?: Array<{
    id: string;
    attribute: string;
    value: string;
  }>;
}

interface NodeDetailOverlayProps {
  entityId: string;
}

/** Extract a property value from entity properties or observations */
function getProp(entity: EntityData, key: string): string | undefined {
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
  pushRow(rows, <Briefcase size={13} />, 'Job', getProp(entity, 'job_title'));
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

/** Build info rows based on entity type */
function getInfoRows(entity: EntityData): InfoRow[] {
  const type = entity.entity_type?.toLowerCase();
  if (type === 'contact') return getContactRows(entity);
  if (type === 'company') return getCompanyRows(entity);
  if (type === 'tag') return getTagRows(entity);
  return [];
}

export const NodeDetailOverlay: React.FC<NodeDetailOverlayProps> = ({
  entityId,
}) => {
  const { tGraphMode } = useTranslation();
  const navigate = useNavigate();
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const switchToClassic = useUIStore((state) => state.switchToClassic);
  const [entity, setEntity] = useState<EntityData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEntity = async () => {
      setLoading(true);
      try {
        const result = await entityDirectClient.get({ id: entityId });
        if (result?.success && result.data) {
          setEntity(result.data);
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
    const entityType = entity?.entity_type?.toLowerCase() || 'contacts';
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

  const entityType = entity?.entity_type || 'Contact';
  const color =
    ENTITY_COLORS[entityType as keyof typeof ENTITY_COLORS] || '#64748b';
  const infoRows = entity ? getInfoRows(entity) : [];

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
      ) : entity ? (
        <>
          {infoRows.length > 0 ? (
            <div className="px-3 py-2.5 space-y-1.5">
              {infoRows.map((row) => (
                <div key={row.label} className="flex items-start gap-2 text-xs">
                  <span className="text-muted-foreground mt-0.5 shrink-0">
                    {row.icon}
                  </span>
                  <span className="text-foreground break-words">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-3 py-3 text-xs text-muted-foreground">
              {tGraphMode('nodeDetail.notFound')}
            </div>
          )}

          {/* Footer */}
          <div className="px-3 py-2 border-t border-border">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleOpenInClassic}
              className="w-full gap-1.5 h-7 text-xs"
              data-testid="open-in-classic-button"
            >
              <ExternalLink size={12} />
              {tGraphMode('nodeDetail.openInClassic')}
            </Button>
          </div>
        </>
      ) : (
        <div className="px-3 py-3 text-xs text-muted-foreground text-center">
          {tGraphMode('nodeDetail.notFound')}
        </div>
      )}
    </div>
  );
};

export default NodeDetailOverlay;

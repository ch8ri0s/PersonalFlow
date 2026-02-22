/**
 * NodeDetailOverlay - Compact floating entity detail card
 *
 * Shows entity info when a node is clicked in graph mode.
 * Includes "Open in Classic" button to switch modes.
 */

import React, { useState, useEffect } from 'react';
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
  if (entity.properties?.[key]) return entity.properties[key];
  return entity.observations?.find((o) => o.attribute === key)?.value;
}

/** Build info rows based on entity type */
function getInfoRows(
  entity: EntityData
): Array<{ icon: React.ReactNode; label: string; value: string }> {
  const rows: Array<{ icon: React.ReactNode; label: string; value: string }> =
    [];
  const type = entity.entity_type?.toLowerCase();

  if (type === 'contact') {
    const jobTitle = getProp(entity, 'job_title');
    const company = getProp(entity, 'company');
    const email = getProp(entity, 'email');
    const phone = getProp(entity, 'phone');
    const bio = getProp(entity, 'bio');

    if (jobTitle)
      rows.push({
        icon: <Briefcase size={13} />,
        label: 'Job',
        value: jobTitle,
      });
    if (company)
      rows.push({
        icon: <Building2 size={13} />,
        label: 'Company',
        value: company,
      });
    if (email)
      rows.push({ icon: <Mail size={13} />, label: 'Email', value: email });
    if (phone)
      rows.push({ icon: <Phone size={13} />, label: 'Phone', value: phone });
    if (bio)
      rows.push({
        icon: <Tag size={13} />,
        label: 'Bio',
        value: bio.length > 80 ? bio.slice(0, 80) + '...' : bio,
      });
  } else if (type === 'company') {
    const industry = getProp(entity, 'industry');
    const domain = getProp(entity, 'domain');
    const website = getProp(entity, 'website');
    const sector = getProp(entity, 'sector');

    if (industry)
      rows.push({
        icon: <Building2 size={13} />,
        label: 'Industry',
        value: industry,
      });
    if (sector)
      rows.push({
        icon: <Briefcase size={13} />,
        label: 'Sector',
        value: sector,
      });
    if (domain)
      rows.push({
        icon: <Globe size={13} />,
        label: 'Domain',
        value: domain,
      });
    if (website)
      rows.push({
        icon: <Globe size={13} />,
        label: 'Website',
        value: website,
      });
  } else if (type === 'tag') {
    const description = getProp(entity, 'description');
    if (description)
      rows.push({
        icon: <Tag size={13} />,
        label: 'Description',
        value: description,
      });
  }

  return rows;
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
        const result = await window.kg.entity.get({ id: entityId });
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
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-primary border-t-transparent" />
        </div>
      ) : entity ? (
        <>
          {infoRows.length > 0 ? (
            <div className="px-3 py-2.5 space-y-1.5">
              {infoRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-start gap-2 text-xs"
                >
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

/**
 * NodeDetailOverlay - Right-side floating entity detail card
 *
 * Shows entity info when a node is clicked in graph mode.
 * Includes "Open in Classic" button to switch modes.
 */

import React, { useState, useEffect } from 'react';
import { X, ExternalLink } from 'lucide-react';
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
  observations: Array<{
    id: string;
    attribute: string;
    value: string;
  }>;
}

interface NodeDetailOverlayProps {
  entityId: string;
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
      entityType === 'company' ? `/companies/${entityId}` : `/contacts/${entityId}`;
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

  return (
    <div
      className="absolute top-4 right-4 bottom-4 w-[360px] z-40 bg-background border border-border rounded-xl shadow-2xl flex flex-col overflow-hidden"
      style={{ borderTopColor: color, borderTopWidth: '3px' }}
      role="dialog"
      aria-label={tGraphMode('nodeDetail.title')}
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      data-testid="node-detail-overlay"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-3 h-3 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <h3 className="text-sm font-semibold text-foreground truncate">
            {loading ? '...' : entity?.name || 'Unknown'}
          </h3>
        </div>
        <button
          onClick={closeNodeDetail}
          className="text-muted-foreground hover:text-foreground shrink-0"
          aria-label={tGraphMode('nodeDetail.close')}
        >
          <X size={16} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-primary border-t-transparent" />
          </div>
        ) : entity ? (
          <div className="space-y-4">
            {/* Type badge */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {tGraphMode('nodeDetail.type')}
              </span>
              <span
                className="text-xs font-medium px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: `${color}20`,
                  color,
                }}
              >
                {entityType}
              </span>
            </div>

            {/* Properties */}
            {entity.observations.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                  {tGraphMode('nodeDetail.properties')}
                </h4>
                <div className="space-y-1.5">
                  {entity.observations.map((obs) => (
                    <div
                      key={obs.id}
                      className="flex items-start gap-2 text-sm"
                    >
                      <span className="text-muted-foreground shrink-0 min-w-[80px]">
                        {obs.attribute}
                      </span>
                      <span className="text-foreground break-words">
                        {obs.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-8 text-sm text-muted-foreground">
            {tGraphMode('nodeDetail.notFound')}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-border">
        <Button
          variant="outline"
          size="sm"
          onClick={handleOpenInClassic}
          className="w-full gap-2"
          data-testid="open-in-classic-button"
        >
          <ExternalLink size={14} />
          {tGraphMode('nodeDetail.openInClassic')}
        </Button>
      </div>
    </div>
  );
};

export default NodeDetailOverlay;

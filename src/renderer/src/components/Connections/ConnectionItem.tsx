// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectionItem Component
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections (AC #2, #3)
 *
 * Displays a single connection with:
 * - Avatar and name of the connected entity
 * - "via X" path showing intermediary entities
 * - Clickable intermediary entities for navigation
 */

import React from 'react';
import { Building2, User, ArrowRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback, Badge } from '../ui';
import type {
  ConnectionEntity,
  DegreeConnection,
} from '../../hooks/domain/useConnectionDegrees';

export interface ConnectionItemProps {
  /** The connection to display */
  connection: DegreeConnection;
  /** Callback when the main entity is clicked */
  onEntityClick?: (entityId: string, entityType: string) => void;
  /** Callback when an intermediary entity is clicked */
  onViaEntityClick?: (entityId: string, entityType: string) => void;
  /** Optional className for styling */
  className?: string;
}

/**
 * Get initials from a display name
 */
const getInitials = (displayName: string): string => {
  const parts = displayName.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (displayName[0] || '?').toUpperCase();
};

/**
 * Get the appropriate icon for an entity type
 */
const EntityIcon = ({ entityType }: { entityType: string }) => {
  if (entityType === 'Company') {
    return <Building2 className="h-4 w-4" />;
  }
  return <User className="h-4 w-4" />;
};

/**
 * Entity chip component for via entities
 */
interface ViaEntityChipProps {
  entity: ConnectionEntity;
  onClick?: (entityId: string, entityType: string) => void;
}

const ViaEntityChip = ({ entity, onClick }: ViaEntityChipProps) => {
  const handleClick = () => {
    onClick?.(entity.id, entity.entityType);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <Badge
      variant="secondary"
      className={cn(
        'flex items-center gap-1 cursor-pointer hover:bg-accent transition-colors',
        'text-xs py-0.5 px-2'
      )}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`View ${entity.displayName}`}
    >
      <EntityIcon entityType={entity.entityType} />
      <span className="max-w-[120px] truncate">{entity.displayName}</span>
    </Badge>
  );
};

/**
 * ConnectionItem displays a connection with its intermediary path
 *
 * @example
 * ```tsx
 * <ConnectionItem
 *   connection={{
 *     entity: { id: '1', entityType: 'Contact', displayName: 'Jane Smith' },
 *     degree: 2,
 *     viaEntities: [{ id: '2', entityType: 'Company', displayName: 'Acme Corp' }],
 *     viaRelations: ['works_at']
 *   }}
 *   onEntityClick={(id) => navigate(`/contacts/${id}`)}
 *   onViaEntityClick={(id, type) => navigate(`/${type.toLowerCase()}s/${id}`)}
 * />
 * ```
 */
export const ConnectionItem = ({
  connection,
  onEntityClick,
  onViaEntityClick,
  className,
}: ConnectionItemProps) => {
  const { entity, viaEntities } = connection;

  const handleEntityClick = () => {
    onEntityClick?.(entity.id, entity.entityType);
  };

  const handleEntityKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleEntityClick();
    }
  };

  return (
    <div
      className={cn(
        'flex items-center gap-3 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors',
        className
      )}
    >
      {/* Main entity avatar and info */}
      <div
        className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
        onClick={handleEntityClick}
        onKeyDown={handleEntityKeyDown}
        role="button"
        tabIndex={0}
        aria-label={`View ${entity.displayName}`}
      >
        <Avatar className="h-10 w-10 flex-shrink-0">
          <AvatarFallback className="bg-primary/10 text-primary text-sm">
            {getInitials(entity.displayName || '')}
          </AvatarFallback>
        </Avatar>

        <div className="flex flex-col min-w-0">
          <span className="font-medium text-sm truncate">
            {entity.displayName}
          </span>
          <span className="text-xs text-muted-foreground">
            {entity.entityType}
          </span>
        </div>
      </div>

      {/* Via path */}
      <div className="flex items-center gap-1 flex-wrap justify-end">
        <span className="text-xs text-muted-foreground mr-1">via</span>
        {viaEntities.map((viaEntity, index) => (
          <React.Fragment key={viaEntity.id}>
            <ViaEntityChip entity={viaEntity} onClick={onViaEntityClick} />
            {index < viaEntities.length - 1 && (
              <ArrowRight className="h-3 w-3 text-muted-foreground mx-0.5" />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

export default ConnectionItem;

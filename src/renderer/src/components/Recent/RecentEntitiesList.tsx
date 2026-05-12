// SPDX-License-Identifier: EUPL-1.2
/**
 * RecentEntitiesList Component
 *
 * Displays a list of recently modified entities (contacts and companies)
 * with type indicators and relative time display.
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Building2 } from 'lucide-react';
import { formatRelativeTime } from '../../utils/dateFormatters';
import type { RecentEntity } from '../../hooks/domain/useRecentEntities';
import { useTranslation } from '../../hooks';
import { isContact } from '../../../../services/kg/entityType';

interface RecentEntitiesListProps {
  /**
   * Array of entities to display
   */
  entities: RecentEntity[];

  /**
   * Loading state - when true, shows loading indicator
   */
  loading?: boolean;

  /**
   * Test ID for the component
   */
  'data-testid'?: string;
}

/**
 * Individual entity list item component
 */
interface EntityListItemProps {
  entity: RecentEntity;
  onClick: () => void;
}

const EntityListItem: React.FC<EntityListItemProps> = ({ entity, onClick }) => {
  const isContactEntity = isContact(entity);
  const Icon = isContactEntity ? Users : Building2;
  const iconAriaLabel = isContactEntity ? 'Contact' : 'Company';

  const entityTypeLabel = isContactEntity ? 'contact' : 'company';

  return (
    <li
      className="flex items-center gap-3 px-4 py-3 hover:bg-accent/50 cursor-pointer transition-colors border-b border-border last:border-b-0"
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      aria-label={`View ${entity.name} ${entityTypeLabel} profile`}
      data-testid={`recent-entity-${entity.id}`}
    >
      <div
        className="flex h-8 w-8 items-center justify-center rounded-full bg-muted"
        aria-hidden="true"
      >
        <Icon
          className="h-4 w-4 text-muted-foreground"
          aria-label={iconAriaLabel}
        />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{entity.name}</p>
        <p className="text-xs text-muted-foreground">
          {formatRelativeTime(entity.updatedAt)}
        </p>
      </div>
    </li>
  );
};

/**
 * Empty state component
 */
const EmptyState: React.FC = () => {
  const { tMessages } = useTranslation();

  return (
    <div className="py-8 text-center">
      <p className="text-sm text-muted-foreground">
        {tMessages('noRecentActivity') || 'No recent activity'}
      </p>
    </div>
  );
};

/**
 * RecentEntitiesList Component
 *
 * Displays a list of recently modified contacts and companies with:
 * - Entity type icon (Users for contacts, Building2 for companies)
 * - Entity name
 * - Relative time since last modification
 * - Click navigation to entity profile
 */
export const RecentEntitiesList: React.FC<RecentEntitiesListProps> = ({
  entities,
  loading = false,
  'data-testid': testId = 'recent-entities-list',
}) => {
  const navigate = useNavigate();
  const { tAccessibility } = useTranslation();

  const handleEntityClick = (entity: RecentEntity) => {
    const path = isContact(entity)
      ? `/contacts/${entity.id}`
      : `/companies/${entity.id}`;
    navigate(path);
  };

  // Empty state
  if (!loading && entities.length === 0) {
    return <EmptyState />;
  }

  return (
    <ul
      className="divide-y divide-border"
      data-testid={testId}
      role="list"
      aria-label={tAccessibility('recentActivity')}
    >
      {entities.map((entity) => (
        <EntityListItem
          key={`${entity.type}-${entity.id}`}
          entity={entity}
          onClick={() => handleEntityClick(entity)}
        />
      ))}
    </ul>
  );
};

export default RecentEntitiesList;

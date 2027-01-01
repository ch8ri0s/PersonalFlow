// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectionPath - Visualize connection path between entities
 *
 * Story 3.5: Traverse Knowledge Graph for Connections
 * Story 3.9: Save Relationship Paths
 *
 * Displays the shortest path between two entities with:
 * - Entity cards showing avatar and name
 * - Labeled relationship arrows between entities
 * - Clickable entities for navigation
 * - "No connection found" message
 * - Bookmark button to save paths (Story 3.9)
 * - Story 95.4: with `entityHref`, each step is a link; `relationLabel`
 *   words each relation for the step it labels
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  UserCircle,
  Building2,
  AlertCircle,
  Link2Off,
  Bookmark,
  BookmarkCheck,
  Loader2,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../ui/shadcn/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui/Tooltip';

/**
 * Entity information for path display
 */
export interface PathEntity {
  id: string;
  type: string;
  name: string;
  /** Given name, for "Ask {first} first" (Story 95.4). */
  firstName?: string;
  properties?: Record<string, unknown>;
}

/**
 * Relation between entities in path
 */
export interface PathRelation {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  relationType: string;
  properties?: Record<string, unknown>;
}

/**
 * Props for ConnectionPath component
 */
export interface ConnectionPathProps {
  /** Entities in the path (ordered from source to target) */
  entities: PathEntity[];
  /** Relations connecting the entities */
  relations: PathRelation[];
  /** Whether a path was found */
  found: boolean;
  /** Degree of separation (number of relations) */
  degreeOfSeparation?: number;
  /** Loading state */
  isLoading?: boolean;
  /** Error message */
  error?: string;
  /** Callback when an entity is clicked */
  onEntityClick?: (entity: PathEntity) => void;
  /** Link target per entity: steps render as links (Story 95.4) */
  entityHref?: (entity: PathEntity) => string;
  /** Accessible name of a step, by its position in the path */
  entityLabel?: (entity: PathEntity, index: number) => string;
  /** Wording of a relation read from `fromEntityId`, the step's left side */
  relationLabel?: (relation: PathRelation, fromEntityId: string) => string;
  /** Additional class name */
  className?: string;
  /** Whether the path is already bookmarked (Story 3.9) */
  isBookmarked?: boolean;
  /** Callback when save path is clicked (Story 3.9) */
  onSavePath?: (path: string[]) => Promise<void>;
  /** Whether a save operation is in progress (Story 3.9) */
  isSaving?: boolean;
  /** Hide the bookmark button (Story 3.9) */
  hideBookmarkButton?: boolean;
}

/**
 * Get icon for entity type
 */
function getEntityIcon(type: string): React.ReactNode {
  switch (type.toLowerCase()) {
    case 'contact':
      return <UserCircle className="h-6 w-6" />;
    case 'company':
      return <Building2 className="h-6 w-6" />;
    default:
      return <UserCircle className="h-6 w-6" />;
  }
}

/**
 * Format relation type for display (e.g., "works_at" -> "Works At")
 */
function formatRelationType(type: string): string {
  return type
    .replaceAll('_', ' ')
    .replaceAll(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Entity card in the path
 */
interface EntityCardProps {
  entity: PathEntity;
  isSource?: boolean;
  isTarget?: boolean;
  onClick?: (entity: PathEntity) => void;
  href?: string;
  label?: string;
}

const cardClass = (isSource?: boolean, isTarget?: boolean): string =>
  cn(
    'flex flex-col items-center p-3 rounded-lg border bg-card min-w-[120px] max-w-[160px]',
    isSource && 'border-primary bg-primary/5',
    isTarget && 'border-success-600 bg-success-600/5'
  );

const interactiveClass =
  'cursor-pointer hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring';

/** Avatar and name of one step. */
const EntityCardBody = ({
  entity,
  isSource,
  isTarget,
}: Omit<EntityCardProps, 'onClick' | 'href' | 'label'>): React.ReactElement => (
  <>
    <span
      className={cn(
        'flex items-center justify-center w-12 h-12 rounded-full bg-muted',
        isSource && 'bg-primary/10 text-primary',
        isTarget && 'bg-success-600/10 text-success-600'
      )}
      aria-hidden="true"
    >
      {getEntityIcon(entity.type)}
    </span>
    <span
      className="mt-2 text-sm font-medium text-center truncate w-full"
      title={entity.name}
    >
      {entity.name}
    </span>
  </>
);

const EntityCard = ({
  entity,
  isSource,
  isTarget,
  onClick,
  href,
  label: givenLabel,
}: EntityCardProps): React.ReactElement => {
  const { t } = useTranslation();
  const label =
    givenLabel ??
    t('connectionPath.entityLabel', {
      name: entity.name,
      type: entity.type,
    });

  if (href) {
    return (
      <Link
        to={href}
        className={cn(cardClass(isSource, isTarget), interactiveClass)}
        aria-label={label}
      >
        <EntityCardBody
          entity={entity}
          isSource={isSource}
          isTarget={isTarget}
        />
      </Link>
    );
  }

  const body = (
    <>
      <EntityCardBody entity={entity} isSource={isSource} isTarget={isTarget} />
      <span className="text-xs text-muted-foreground">{entity.type}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={cn(cardClass(isSource, isTarget), interactiveClass)}
        onClick={() => onClick(entity)}
        aria-label={label}
      >
        {body}
      </button>
    );
  }

  return (
    <div className={cardClass(isSource, isTarget)} aria-label={label}>
      {body}
    </div>
  );
};

/**
 * Relation arrow between entities
 */
interface RelationArrowProps {
  relation: PathRelation;
  label?: string;
}

const RelationArrow = ({
  relation,
  label,
}: RelationArrowProps): React.ReactElement => {
  return (
    <div className="flex flex-col items-center px-2">
      <ArrowRight
        className="h-5 w-5 text-muted-foreground"
        aria-hidden="true"
      />
      <span className="text-xs text-muted-foreground whitespace-nowrap">
        {label ?? formatRelationType(relation.relationType)}
      </span>
    </div>
  );
};

/** Spinner while saving, then filled or empty bookmark. */
const BookmarkIcon = ({
  bookmarked,
  isSaving,
}: {
  bookmarked: boolean;
  isSaving: boolean;
}): React.ReactElement => {
  if (isSaving) {
    return <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />;
  }
  if (bookmarked) return <BookmarkCheck className="h-4 w-4" />;
  return <Bookmark className="h-4 w-4" />;
};

/** Story 3.9 — save the path as a bookmark. */
const BookmarkButton = ({
  bookmarked,
  isSaving,
  onSave,
}: {
  bookmarked: boolean;
  isSaving: boolean;
  onSave: () => void | Promise<void>;
}): React.ReactElement => {
  const { t } = useTranslation();
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            onClick={onSave}
            disabled={bookmarked || isSaving}
            aria-label={
              bookmarked
                ? t('connectionPath.alreadyBookmarked')
                : t('connectionPath.savePath')
            }
            className={cn('gap-2', bookmarked && 'text-primary')}
          >
            <BookmarkIcon bookmarked={bookmarked} isSaving={isSaving} />
            <span className="hidden sm:inline">
              {bookmarked
                ? t('connectionPath.saved')
                : t('connectionPath.savePath')}
            </span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {bookmarked
            ? t('connectionPath.alreadyBookmarked')
            : t('connectionPath.savePathTooltip')}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

/**
 * ConnectionPath component
 */
export const ConnectionPath = ({
  entities,
  relations,
  found,
  degreeOfSeparation,
  isLoading,
  error,
  onEntityClick,
  entityHref,
  entityLabel,
  relationLabel,
  className,
  isBookmarked = false,
  onSavePath,
  isSaving = false,
  hideBookmarkButton = false,
}: ConnectionPathProps): React.ReactElement => {
  const { t } = useTranslation();
  const [localBookmarked, setLocalBookmarked] = useState(isBookmarked);

  // Handle save path click
  const handleSavePath = async (): Promise<void> => {
    if (!onSavePath || localBookmarked || isSaving) return;

    const pathIds = entities.map((e) => e.id);
    await onSavePath(pathIds);
    setLocalBookmarked(true);
  };

  // Sync with prop changes
  React.useEffect(() => {
    setLocalBookmarked(isBookmarked);
  }, [isBookmarked]);

  // Loading state
  if (isLoading) {
    return (
      <div className={cn('flex items-center justify-center p-6', className)}>
        <div className="animate-pulse flex items-center gap-2 text-muted-foreground">
          <div
            className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"
            aria-hidden="true"
          />
          {t('connectionPath.searching')}
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center p-6 gap-2',
          className
        )}
      >
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-destructive">{error}</p>
      </div>
    );
  }

  // No path found
  if (!found) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center p-6 gap-2',
          className
        )}
      >
        <Link2Off className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground text-center">
          {t('connectionPath.noConnection')}
        </p>
        <p className="text-xs text-muted-foreground text-center">
          {t('connectionPath.noConnectionHint')}
        </p>
      </div>
    );
  }

  // Determine if bookmark button should be shown
  const showBookmarkButton =
    !hideBookmarkButton && onSavePath && entities.length >= 2;

  // Path found - render visualization
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* Header with degree of separation and bookmark button */}
      <div className="flex items-center justify-between px-4">
        {/* Degree of separation badge */}
        {degreeOfSeparation !== undefined && degreeOfSeparation > 0 ? (
          <div className="text-sm text-muted-foreground">
            {t('connectionPath.degreeOfSeparation', {
              count: degreeOfSeparation,
            })}
          </div>
        ) : (
          <div />
        )}

        {/* Bookmark button (Story 3.9) */}
        {showBookmarkButton && (
          <BookmarkButton
            bookmarked={localBookmarked}
            isSaving={isSaving}
            onSave={handleSavePath}
          />
        )}
      </div>

      {/* Path visualization */}
      <div className="flex items-center justify-center flex-wrap gap-2 p-4 overflow-x-auto">
        {entities.map((entity, index) => (
          <React.Fragment key={entity.id}>
            <EntityCard
              entity={entity}
              isSource={index === 0}
              isTarget={index === entities.length - 1}
              onClick={onEntityClick}
              href={entityHref?.(entity)}
              label={entityLabel?.(entity, index)}
            />
            {index < relations.length && (
              <RelationArrow
                relation={relations[index]}
                label={relationLabel?.(relations[index], entity.id)}
              />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

export default ConnectionPath;

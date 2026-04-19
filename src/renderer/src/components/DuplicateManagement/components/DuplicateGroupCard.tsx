// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateGroupCard Component
 *
 * Renders a simplified duplicate group card with:
 * - Status badge + representative name + duplicate count (row 1)
 * - Confidence percentage + detection date (row 2)
 * - Name variation indicator + click affordance (row 3)
 *
 * Max height: 120px per FR-007/SC-003
 */

import React from 'react';
import {
  FaExclamationTriangle,
  FaCheck,
  FaTimes,
  FaEye,
  FaChevronRight,
  FaUsers,
  FaLink,
  FaEnvelope,
  FaPhone,
} from 'react-icons/fa';
import type {
  DuplicateGroup,
  DuplicateStatus,
  DuplicateGroupMember,
  DedupeMatchType,
} from '../../../../../contracts/dedup/duplicate-detection.contract';
import { getContactDisplayName } from '../../../utils/contactUtils';
import { useTranslation } from '../../../hooks';

/**
 * Runtime view of a DuplicateGroup as it arrives in the renderer.
 *
 * The IPC client (`duplicateDirectClient`) is configured with
 * `transformToCamelCase: true`, so snake_case fields from the backend
 * (entity_type, confidence_score, created_at, match_type, …) arrive as
 * camelCase. The contract still types them as snake_case (matches the
 * Zod wire schema), so we narrow at access points via this view type.
 */
interface DuplicateGroupView {
  entityType: 'Contact' | 'Company';
  confidenceScore: number;
  createdAt: string;
  matchType?: DedupeMatchType;
}

const asView = (group: DuplicateGroup): DuplicateGroupView =>
  group as unknown as DuplicateGroupView;

interface DuplicateGroupCardProps {
  group: DuplicateGroup;
  onSelect: (group: DuplicateGroup) => void;
}

/**
 * Gets display name for an entity based on entity type
 * Entity structure: { id, type, name, properties: { first_name, last_name, ... } }
 */
const getEntityDisplayName = (
  entity: Record<string, unknown> | null | undefined,
  entityType: 'Contact' | 'Company'
): string => {
  if (!entity) return 'Unknown';

  // Entity has 'name' directly and 'properties' for detailed fields
  const name = entity.name as string | undefined;
  const properties = entity.properties as Record<string, unknown> | undefined;

  if (entityType === 'Company') {
    return name || 'Unnamed Company';
  }

  // Contact - try properties first, then fall back to name
  if (properties) {
    const displayName = getContactDisplayName({
      first_name: properties.first_name as string | undefined,
      last_name: properties.last_name as string | undefined,
      name: name,
    });
    if (displayName !== 'Unnamed Contact') return displayName;
  }

  return name || 'Unnamed Contact';
};

/**
 * Gets the representative (most complete) name from group members
 * Selects the name with the longest display string
 */
const getRepresentativeName = (
  members: DuplicateGroupMember[] | undefined,
  entityType: 'Contact' | 'Company'
): string => {
  if (!members || members.length === 0) return 'Unknown';

  let bestName = '';
  let bestLength = 0;

  for (const member of members) {
    const entity = member.entity as Record<string, unknown> | undefined;
    const displayName = getEntityDisplayName(entity, entityType);
    if (
      displayName.length > bestLength &&
      displayName !== 'Unknown' &&
      displayName !== 'Unnamed Contact' &&
      displayName !== 'Unnamed Company'
    ) {
      bestName = displayName;
      bestLength = displayName.length;
    }
  }

  return (
    bestName ||
    getEntityDisplayName(
      members[0]?.entity as Record<string, unknown> | undefined,
      entityType
    )
  );
};

/**
 * Detects if there are name variations across group members
 * Returns true if members have different display names
 */
const hasNameVariations = (
  members: DuplicateGroupMember[] | undefined,
  entityType: 'Contact' | 'Company'
): boolean => {
  if (!members || members.length <= 1) return false;

  const names = new Set<string>();
  for (const member of members) {
    const entity = member.entity as Record<string, unknown> | undefined;
    const displayName = getEntityDisplayName(entity, entityType)
      .toLowerCase()
      .trim();
    if (displayName && displayName !== 'unknown') {
      names.add(displayName);
    }
  }

  return names.size > 1;
};

/**
 * Gets the confidence text color class based on score
 */
const getConfidenceTextColor = (confidence: number): string => {
  if (confidence >= 0.9) return 'text-error-600 dark:text-error-300';
  if (confidence >= 0.8) return 'text-orange-600 dark:text-orange-400';
  if (confidence >= 0.7) return 'text-warning-600 dark:text-warning-400';
  return 'text-muted-foreground';
};

const getStatusBadge = (
  status: DuplicateStatus,
  t: (key: string) => string
) => {
  const badgeClasses =
    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium';

  switch (status) {
    case 'pending':
      return (
        <span
          className={`${badgeClasses} bg-warning-100 text-warning-800 dark:bg-warning-800/30 dark:text-warning-400`}
          data-testid="status-badge-pending"
        >
          <FaExclamationTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
          {t('status.pending')}
        </span>
      );
    case 'reviewed':
      return (
        <span
          className={`${badgeClasses} bg-info-100 text-info-700 dark:bg-info-700/40 dark:text-info-200`}
          data-testid="status-badge-reviewed"
        >
          <FaEye className="mr-1 h-3 w-3" aria-hidden="true" />
          {t('status.reviewed')}
        </span>
      );
    case 'merged':
      return (
        <span
          className={`${badgeClasses} bg-success-100 text-success-800 dark:bg-success-950/30 dark:text-success-300`}
          data-testid="status-badge-merged"
        >
          <FaCheck className="mr-1 h-3 w-3" aria-hidden="true" />
          {t('status.merged')}
        </span>
      );
    case 'dismissed':
      return (
        <span
          className={`${badgeClasses} bg-muted text-muted-foreground`}
          data-testid="status-badge-dismissed"
        >
          <FaTimes className="mr-1 h-3 w-3" aria-hidden="true" />
          {t('status.dismissed')}
        </span>
      );
    default:
      return (
        <span className={`${badgeClasses} bg-muted text-muted-foreground`}>
          {status}
        </span>
      );
  }
};

/**
 * Gets the match type badge based on detection method
 * - exact: Green badge with link icon (100% confidence)
 * - email_only: Blue badge with email icon (partial match)
 * - phone_only: Blue badge with phone icon (partial match)
 * - fuzzy: Purple badge (similarity-based)
 */
const getMatchTypeBadge = (
  matchType: DedupeMatchType | undefined,
  t: (key: string) => string
) => {
  if (!matchType) return null;

  const badgeClasses =
    'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium';

  switch (matchType) {
    case 'exact':
      return (
        <span
          className={`${badgeClasses} bg-success-100 text-success-800 dark:bg-success-950/30 dark:text-success-300`}
          data-testid="match-type-badge-exact"
          title={t('matchType.exact')}
        >
          <FaLink className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
          {t('matchType.exact')}
        </span>
      );
    case 'email_only':
      return (
        <span
          className={`${badgeClasses} bg-info-100 text-info-700 dark:bg-info-700/40 dark:text-info-200`}
          data-testid="match-type-badge-email"
          title={t('matchType.email_only')}
        >
          <FaEnvelope className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
          {t('matchType.email_only')}
        </span>
      );
    case 'phone_only':
      return (
        <span
          className={`${badgeClasses} bg-info-100 text-info-700 dark:bg-info-700/40 dark:text-info-200`}
          data-testid="match-type-badge-phone"
          title={t('matchType.phone_only')}
        >
          <FaPhone className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
          {t('matchType.phone_only')}
        </span>
      );
    case 'fuzzy':
      return (
        <span
          className={`${badgeClasses} bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200`}
          data-testid="match-type-badge-fuzzy"
          title={t('matchType.fuzzy')}
        >
          {t('matchType.fuzzy')}
        </span>
      );
    default:
      return null;
  }
};

/**
 * Generate accessible description for the duplicate group
 */
const getGroupAriaLabel = (group: DuplicateGroup): string => {
  const view = asView(group);
  const memberCount = group.members?.length || 0;
  const confidence = Math.round(view.confidenceScore * 100);
  return `${view.entityType} duplicate group with ${memberCount} potential duplicates, ${confidence}% match confidence, status: ${group.status}. Press Enter to review.`;
};

/**
 * Formats a date string for display
 */
const formatDate = (dateString: string): string => {
  try {
    return new Date(dateString).toLocaleDateString();
  } catch {
    return 'Unknown';
  }
};

export const DuplicateGroupCard: React.FC<DuplicateGroupCardProps> = ({
  group,
  onSelect,
}) => {
  const { tDuplicates } = useTranslation();

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(group);
    }
  };

  const view = asView(group);
  const memberCount = group.members?.length || 0;
  const headingId = `group-heading-${group.id}`;
  const confidencePercentage = Math.round(view.confidenceScore * 100);
  const representativeName = getRepresentativeName(
    group.members,
    view.entityType
  );
  const showVariationIndicator = hasNameVariations(
    group.members,
    view.entityType
  );

  return (
    <article
      onClick={() => onSelect(group)}
      onKeyDown={handleKeyDown}
      className="rounded-lg border bg-card p-3 shadow-sm transition-colors hover:bg-muted/30 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 max-h-[120px]"
      data-testid={`duplicate-card-${group.id}`}
      role="button"
      tabIndex={0}
      aria-labelledby={headingId}
      aria-label={getGroupAriaLabel(group)}
    >
      {/* Row 1: Status + Name + Count */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {getStatusBadge(group.status, tDuplicates)}
          <h3
            id={headingId}
            className="text-sm font-medium truncate"
            data-testid="duplicate-card-title"
            title={representativeName}
          >
            {representativeName}
          </h3>
        </div>
        <div className="flex items-center gap-1 text-sm text-muted-foreground shrink-0">
          <FaUsers className="h-3 w-3" aria-hidden="true" />
          <span data-testid="duplicate-card-count">{memberCount}</span>
        </div>
      </div>

      {/* Row 2: Confidence + Match Type + Date */}
      <div className="flex items-center justify-between text-xs mb-2">
        <div className="flex items-center gap-2">
          <span
            className={`font-medium ${getConfidenceTextColor(view.confidenceScore)}`}
            data-testid="duplicate-card-confidence"
            aria-label={`${confidencePercentage}% match confidence`}
          >
            {confidencePercentage}%{' '}
            {tDuplicates('card.matchConfidence').toLowerCase()}
          </span>
          {getMatchTypeBadge(view.matchType, tDuplicates)}
        </div>
        <span className="text-muted-foreground">
          {tDuplicates('card.detected')} {formatDate(view.createdAt)}
        </span>
      </div>

      {/* Row 3: Variation indicator + Click affordance */}
      <div className="flex items-center justify-between text-xs">
        <div className="text-muted-foreground">
          {showVariationIndicator && (
            <span data-testid="duplicate-card-variations">
              +{memberCount - 1} {tDuplicates('card.nameVariations')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-primary">
          <span className="text-xs">{tDuplicates('actions.review')}</span>
          <FaChevronRight className="h-3 w-3" aria-hidden="true" />
        </div>
      </div>
    </article>
  );
};

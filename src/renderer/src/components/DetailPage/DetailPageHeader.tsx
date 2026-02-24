// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared header component for Contact and Company detail pages
 * Matches UI spec with back button, entity card, actions, and navigation
 */

import React from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Badge } from '../ui';
import { InlineEditField } from '../shared/InlineEditField';
import { LastInteractionDate } from '../shared/LastInteractionDate';
import type { LastInteraction } from '../../hooks/domain/useLastInteraction';

interface DetailPageHeaderAction {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  variant?: 'default' | 'outline' | 'destructive';
  className?: string;
  'data-testid'?: string;
  /** Optional custom render function — replaces the default Button with arbitrary content (e.g. a Popover) */
  render?: (action: DetailPageHeaderAction) => React.ReactNode;
}

interface DetailPageHeaderProps {
  // Back button
  backLabel: string;
  onBack: () => void;

  // Actions
  actions: DetailPageHeaderAction[];

  // Navigation
  onPrevious?: () => void;
  onNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
  currentPosition?: number;
  totalItems?: number;

  // Content (passed as children)
  children: React.ReactNode;

  // Testing
  'data-testid'?: string;
}

interface NavigationControlsProps {
  onPrevious?: () => void;
  onNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
  currentPosition?: number;
  totalItems?: number;
}

const NavigationControls: React.FC<NavigationControlsProps> = ({
  onPrevious,
  onNext,
  hasPrevious = true,
  hasNext = true,
  currentPosition,
  totalItems,
}) => {
  if (!onPrevious && !onNext) return null;

  return (
    <>
      <div className="w-px h-6 bg-border mx-1" />
      <Button
        variant="ghost"
        size="icon"
        onClick={onPrevious}
        disabled={!hasPrevious}
        className="h-8 w-8"
        aria-label="Previous entity"
        data-testid="entity-nav-previous"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </Button>
      {currentPosition !== undefined && totalItems !== undefined && (
        <span
          className="text-sm text-muted-foreground px-2"
          data-testid="entity-position-indicator"
        >
          {currentPosition} of {totalItems}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon"
        onClick={onNext}
        disabled={!hasNext}
        className="h-8 w-8"
        aria-label="Next entity"
        data-testid="entity-nav-next"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </>
  );
};

export const DetailPageHeader: React.FC<DetailPageHeaderProps> = ({
  backLabel,
  onBack,
  actions,
  onPrevious,
  onNext,
  hasPrevious = true,
  hasNext = true,
  currentPosition,
  totalItems,
  children,
  'data-testid': dataTestId,
}) => {
  return (
    <div className="border-b" data-testid={dataTestId}>
      {/* Top row: Back button, Actions, Navigation */}
      <div className="flex items-center justify-between px-6 py-3">
        {/* Left: Back button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="text-muted-foreground hover:text-foreground -ml-2"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          {backLabel}
        </Button>

        {/* Right: Actions and Navigation */}
        <div className="flex items-center gap-2">
          {/* Action buttons */}
          {actions.map((action) =>
            action.render ? (
              <React.Fragment key={action.label}>
                {action.render(action)}
              </React.Fragment>
            ) : (
              <Button
                key={action.label}
                variant={action.variant || 'outline'}
                size="sm"
                onClick={action.onClick}
                className={action.className}
                data-testid={action['data-testid']}
              >
                {action.icon}
                {action.label}
              </Button>
            )
          )}

          <NavigationControls
            onPrevious={onPrevious}
            onNext={onNext}
            hasPrevious={hasPrevious}
            hasNext={hasNext}
            currentPosition={currentPosition}
            totalItems={totalItems}
          />
        </div>
      </div>

      {/* Content row: Entity card */}
      <div className="px-6 pb-6">{children}</div>
    </div>
  );
};

interface EntityCardProps {
  avatar?: React.ReactNode;
  name: string;
  status?: string;
  subtitle?: React.ReactNode;
  tags?: string[];
  'data-testid'?: string;
  /** Optional callback for inline name editing - if provided, name becomes editable */
  onNameSave?: (value: string) => Promise<void>;
  /** Optional callback for inline subtitle editing - if provided, subtitle becomes editable */
  onSubtitleSave?: (value: string) => Promise<void>;
  /** Subtitle as string for editing (used when onSubtitleSave is provided) */
  subtitleText?: string;
  /** Last interaction data for contacts (Story 3-4) */
  lastInteraction?: LastInteraction | null;
}

export const EntityCard: React.FC<EntityCardProps> = ({
  avatar,
  name,
  status,
  subtitle,
  tags,
  'data-testid': dataTestId,
  onNameSave,
  onSubtitleSave,
  subtitleText,
  lastInteraction,
}) => {
  return (
    <div className="flex items-start gap-4" data-testid={dataTestId}>
      {/* Avatar */}
      {avatar && <div className="flex-shrink-0">{avatar}</div>}

      {/* Details */}
      <div className="flex-1 min-w-0">
        {/* Name and status */}
        <div className="flex items-center gap-2 mb-1">
          {onNameSave ? (
            <InlineEditField
              value={name}
              onSave={onNameSave}
              placeholder="Enter name"
              allowEmpty={false}
              className="text-2xl font-semibold"
              displayClassName="text-2xl font-semibold p-0"
              inputClassName="text-2xl font-semibold"
              aria-label="Entity name"
              data-testid="entity-name-field"
            />
          ) : (
            <h1 className="text-2xl font-semibold">{name}</h1>
          )}
          {status && (
            <Badge variant="default" className="bg-black text-white">
              {status}
            </Badge>
          )}
        </div>

        {/* Subtitle (job title, company info, etc) */}
        {onSubtitleSave && subtitleText !== undefined ? (
          <div className="mb-2">
            <InlineEditField
              value={subtitleText}
              onSave={onSubtitleSave}
              placeholder="Add job title"
              allowEmpty={true}
              className="text-sm text-muted-foreground"
              displayClassName="text-sm text-muted-foreground p-0"
              inputClassName="text-sm"
              aria-label="Job title"
              data-testid="entity-subtitle-field"
            />
          </div>
        ) : subtitle ? (
          <p className="text-sm text-muted-foreground mb-2 flex items-center gap-1">
            {subtitle}
          </p>
        ) : null}

        {/* Last Interaction (Story 3-4) */}
        {lastInteraction !== undefined && (
          <div className="mb-2" data-testid="entity-last-interaction">
            <LastInteractionDate
              lastInteraction={lastInteraction}
              showIcon
              showType
            />
          </div>
        )}

        {/* Tags */}
        {tags && tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="font-normal">
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

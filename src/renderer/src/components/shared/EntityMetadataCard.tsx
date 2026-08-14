// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityMetadataCard Component
 *
 * Displays created/updated timestamps and optional source for any entity.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardContent, CardHeader } from '../../ui';

export interface EntityMetadataCardProps {
  /** Creation timestamp */
  createdAt?: string;
  /** Last update timestamp */
  updatedAt?: string;
  /**
   * Story 55.1: last real verification timestamp. `null`/undefined renders as
   * "never verified" — distinct from `updatedAt` ("last touched").
   */
  lastVerifiedAt?: string | null;
  /**
   * When provided, renders a "Mark verified" action that stamps
   * `last_verified_at` without changing any field.
   */
  onMarkVerified?: () => void;
  /** Disables the mark-verified action while a request is in flight. */
  isVerifying?: boolean;
  /** Data source */
  source?: string;
  /** Test ID */
  'data-testid'?: string;
}

export const EntityMetadataCard: React.FC<EntityMetadataCardProps> = ({
  createdAt,
  updatedAt,
  lastVerifiedAt,
  onMarkVerified,
  isVerifying,
  source,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();

  return (
    <Card data-testid={dataTestId}>
      <CardHeader>
        <h2 className="text-lg font-semibold">{t('contacts.metadata')}</h2>
      </CardHeader>
      <CardContent className="space-y-3">
        <div data-testid={dataTestId ? `${dataTestId}-created` : undefined}>
          <p className="text-sm font-medium text-muted-foreground">
            {t('contacts.created')}
          </p>
          <p className="text-sm">
            {createdAt
              ? new Date(createdAt).toLocaleDateString()
              : t('common.unknown')}
          </p>
        </div>
        <div data-testid={dataTestId ? `${dataTestId}-updated` : undefined}>
          <p className="text-sm font-medium text-muted-foreground">
            {t('contacts.lastUpdated')}
          </p>
          <p className="text-sm">
            {updatedAt
              ? new Date(updatedAt).toLocaleDateString()
              : t('common.unknown')}
          </p>
        </div>
        {source && (
          <div data-testid={dataTestId ? `${dataTestId}-source` : undefined}>
            <p className="text-sm font-medium text-muted-foreground">
              {t('common.source')}
            </p>
            <p className="text-sm">{source}</p>
          </div>
        )}
        {onMarkVerified && (
          <div
            className="flex items-end justify-between gap-3"
            data-testid={dataTestId ? `${dataTestId}-verified` : undefined}
          >
            <div>
              <p className="text-sm font-medium text-muted-foreground">
                {t('contacts.lastVerified', 'Last verified')}
              </p>
              <p className="text-sm">
                {lastVerifiedAt
                  ? new Date(lastVerifiedAt).toLocaleDateString()
                  : t('contacts.neverVerified', 'Never verified')}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={onMarkVerified}
              disabled={isVerifying}
              aria-label={t('contacts.markVerified', 'Mark verified')}
              data-testid={
                dataTestId ? `${dataTestId}-mark-verified` : undefined
              }
            >
              {t('contacts.markVerified', 'Mark verified')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

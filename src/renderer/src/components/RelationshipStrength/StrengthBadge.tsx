// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  CircleDashed,
  Snowflake,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import type {
  RelationshipStrength,
  StrengthBand,
} from '../../ipc/operations/strengthOperations';

const BAND_ICON: Record<StrengthBand, LucideIcon> = {
  strong: TrendingUp,
  good: Activity,
  weak: TrendingDown,
  cold: Snowflake,
  none: CircleDashed,
};

export interface StrengthBadgeProps {
  strength: Pick<RelationshipStrength, 'band' | 'score'>;
  className?: string;
}

/**
 * Story 11.2: band + score. The band is carried by icon AND text AND the
 * aria-label — never by color alone (accessibility rule).
 */
export const StrengthBadge: React.FC<StrengthBadgeProps> = ({
  strength,
  className,
}) => {
  const { t } = useTranslation();
  const Icon = BAND_ICON[strength.band];
  const band = t(`relationshipStrength.bands.${strength.band}`);
  return (
    <span
      data-testid="strength-badge"
      aria-label={t('relationshipStrength.cellAria', {
        score: strength.score,
        band,
      })}
      className={cn('inline-flex items-center gap-1.5 text-sm', className)}
    >
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="text-foreground">{band}</span>
      <span className="text-muted-foreground">{strength.score}</span>
    </span>
  );
};

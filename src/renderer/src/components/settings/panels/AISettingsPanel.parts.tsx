// SPDX-License-Identifier: EUPL-1.2
import { FC } from 'react';
import { Badge } from '../../../ui';

/* ─── Threshold Bar (visual indicator) ─── */

export interface ThresholdBarProps {
  label: string;
  description: string;
  value: number;
  variant: 'success' | 'warning' | 'muted';
  dataTestId?: string;
}

export const ThresholdBar: FC<ThresholdBarProps> = ({
  label,
  description,
  value,
  variant,
  dataTestId,
}) => {
  const pct = Math.round(value * 100);
  const colorMap = {
    success: 'bg-success-600',
    warning: 'bg-warning-600',
    muted: 'bg-muted-foreground/40',
  };

  return (
    <div className="space-y-1" data-testid={dataTestId}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <Badge variant="outline" className="text-xs">
          {pct}%
        </Badge>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full ${colorMap[variant]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
};

/* ─── Weight Row ─── */

export interface WeightRowProps {
  label: string;
  value: number;
}

export const WeightRow: FC<WeightRowProps> = ({ label, value }) => {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-primary/60"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs font-medium text-foreground w-8 text-right">
          {pct}%
        </span>
      </div>
    </div>
  );
};

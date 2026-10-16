// SPDX-License-Identifier: EUPL-1.2
/**
 * ProfileGapItem — one gap in the Profile Gaps panel (Story 49.3).
 *
 * Copy is localized from `gapType` + `daysSince`; the backend `description` and
 * `recommendedAction` are English MCP fallbacks and are never rendered here.
 * Severity is shown as text plus an icon, exactly as received; assistive
 * technology hears it as "High priority" through the action's description.
 * Story 49.4 adds the Dismiss and Snooze controls beside the action.
 */
import React, { useId } from 'react';
import {
  Briefcase,
  Building2,
  Clock,
  Globe,
  Mail,
  Phone,
  SignalHigh,
  SignalLow,
  SignalMedium,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '../../ui';
import { cn } from '../../utils/cn';
import { useTranslation } from 'react-i18next';
import type {
  GapSeverity,
  GapSignalView,
  GapType,
} from '../../ipc/operations/intelligenceOperations';
import {
  ProfileGapDispositionControls,
  type GapDispositionHandlers,
} from './ProfileGapDispositionControls';

// Exhaustive over the union: a new gap type fails compilation here.
const GAP_ICONS: Record<GapType, LucideIcon> = {
  missing_email: Mail,
  missing_phone: Phone,
  missing_linkedin: Globe,
  missing_company_relation: Building2,
  incomplete_role: Briefcase,
  stale_interaction: Clock,
  orphan: Unlink,
};

const SEVERITY_ICONS: Record<GapSeverity, LucideIcon> = {
  high: SignalHigh,
  medium: SignalMedium,
  low: SignalLow,
};

// Color is layered on top of the text + icon, never the only signal.
const SEVERITY_CLASSES: Record<GapSeverity, string> = {
  high: 'text-[var(--color-error-700)] dark:text-[var(--color-error-300)]',
  medium: 'text-[var(--color-warning-600)]',
  low: 'text-muted-foreground',
};

export function gapDescriptionKey(gap: GapSignalView): string {
  if (gap.gapType === 'stale_interaction' && gap.daysSince === null) {
    return 'gaps.stale_interaction.descriptionNever';
  }
  return `gaps.${gap.gapType}.description`;
}

interface ProfileGapItemProps {
  gap: GapSignalView;
  onAction: (gapType: GapType) => void;
  registerAction: (gapType: GapType, el: HTMLButtonElement | null) => void;
  onActionFocus: (gapType: GapType) => void;
  onActionBlur: (
    gapType: GapType,
    event: React.FocusEvent<HTMLButtonElement>
  ) => void;
  dispositions: GapDispositionHandlers;
  /** Gaps grouped under this one (orphan only). */
  children?: React.ReactNode;
}

export const ProfileGapItem: React.FC<ProfileGapItemProps> = ({
  gap,
  onAction,
  registerAction,
  onActionFocus,
  onActionBlur,
  dispositions,
  children,
}) => {
  const { t } = useTranslation();
  const baseId = useId();
  const Icon = GAP_ICONS[gap.gapType];
  const SeverityIcon = SEVERITY_ICONS[gap.severity];
  const descriptionId = `${baseId}-description`;
  const severityId = `${baseId}-severity`;

  return (
    <li className="py-2" data-testid={`profile-gap-${gap.gapType}`}>
      <div className="flex items-start gap-3">
        <Icon
          className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="flex-1 min-w-0">
          <p id={descriptionId} className="text-sm">
            {t(gapDescriptionKey(gap), { daysSince: gap.daysSince })}
          </p>
          <span
            id={severityId}
            className={cn(
              'inline-flex items-center gap-1 text-xs font-medium',
              SEVERITY_CLASSES[gap.severity]
            )}
            data-testid={`profile-gap-${gap.gapType}-severity`}
          >
            <SeverityIcon className="h-3 w-3" aria-hidden="true" />
            <span aria-hidden="true">{t(`gaps.severity.${gap.severity}`)}</span>
            <span className="sr-only">
              {t(`gaps.severityAccessible.${gap.severity}`)}
            </span>
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          ref={(el) => registerAction(gap.gapType, el)}
          onClick={() => onAction(gap.gapType)}
          onFocus={() => onActionFocus(gap.gapType)}
          onBlur={(event) => onActionBlur(gap.gapType, event)}
          aria-describedby={`${descriptionId} ${severityId}`}
          data-testid={`profile-gap-${gap.gapType}-action`}
        >
          {t(`gaps.${gap.gapType}.action`)}
        </Button>
        <ProfileGapDispositionControls
          gapType={gap.gapType}
          onControlFocus={onActionFocus}
          {...dispositions}
        />
      </div>
      {children}
    </li>
  );
};

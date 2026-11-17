// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: lock shown beside a contact or company name in the lists when
 * the entity is private from AI assistants. The icon is decorative; the text
 * alternative is an `sr-only` label (and a `title` for sighted hover), so the
 * state is never conveyed by the icon alone.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';

export const SensitiveLockIndicator: React.FC<{ className?: string }> = ({
  className,
}) => {
  const { t } = useTranslation();
  const label = t('aiPrivacy.lockLabel');
  return (
    <span
      className={className ?? 'inline-flex shrink-0 text-muted-foreground'}
      title={label}
      data-testid="sensitive-lock-indicator"
    >
      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
};

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface PreAuditMarkerProps {
  t: (key: string, params?: Record<string, string>) => string;
}

export const PreAuditMarker: React.FC<PreAuditMarkerProps> = ({ t }) => (
  <button
    type="button"
    className="inline-flex items-center px-1.5 py-0.5 rounded text-xs
               text-[var(--color-gray-400)] border border-dashed border-[var(--color-gray-300)]
               dark:text-[var(--color-gray-500)] dark:border-[var(--color-gray-600)]
               cursor-default focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-500)]"
    aria-label={t('provenance.preAuditMarker.ariaLabel')}
    data-testid="provenance-pre-audit-marker"
  >
    {t('provenance.preAuditMarker.label')}
  </button>
);

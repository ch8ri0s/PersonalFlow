// SPDX-License-Identifier: EUPL-1.2
/**
 * Export steps per source (Story 90.2, FR-L5): how to save contacts as a CSV
 * or vCard file from Outlook, Outlook.com, Google Contacts or iCloud.
 *
 * Its own component so the onboarding import dialog (Story 93.5) reuses it.
 * The caller picks the mode from the platform (the same `!isMac()` rule as
 * the step-1 export note): expanded off macOS, behind a collapsed
 * "Exporting from another app" disclosure on macOS.
 *
 * UX-DR69 exception: these strings (`import.exportHints.*`) are the one place
 * a screen may name Outlook, and only as an app to export a file from, never
 * as a source to connect. `tests/unit/components/BulkImport/ExportHints.strings.test.ts`
 * pins that exception to these keys.
 */
import React, { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { setupCn, setupFocusRing, setupTextLinkClass } from '../setup';

/** The sources, in FR-L5 order, with their step keys under `sources.<id>`. */
export const EXPORT_HINT_SOURCES = [
  { id: 'outlook', steps: ['step1', 'step2', 'step3', 'newOutlook'] },
  { id: 'outlookCom', steps: ['step1', 'step2', 'step3'] },
  { id: 'google', steps: ['step1', 'step2', 'step3'] },
  { id: 'icloud', steps: ['step1', 'step2', 'step3'] },
] as const;

export type ExportHintSourceId = (typeof EXPORT_HINT_SOURCES)[number]['id'];

type HeadingLevel = 2 | 3;

export interface ExportHintsProps {
  /**
   * `true` on macOS: only a collapsed "Exporting from another app" trigger
   * shows until the user opens it. `false` shows the steps at once.
   */
  collapsible: boolean;
  /** Level of the block's heading: 2 on a page, 3 inside a titled dialog. */
  headingLevel?: HeadingLevel;
  className?: string;
}

export const ExportHints: React.FC<ExportHintsProps> = ({
  collapsible,
  headingLevel = 2,
  className,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const Heading = `h${headingLevel}` as const;
  const SourceHeading = `h${headingLevel + 1}` as 'h3' | 'h4';
  const showSteps = !collapsible || open;

  return (
    <section
      className={setupCn('rounded-lg border bg-card p-[20px]', className)}
      data-testid="import-export-hints"
      aria-labelledby={`${panelId}-heading`}
    >
      <Heading
        id={`${panelId}-heading`}
        className="text-base font-semibold text-foreground"
      >
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            // Only points at the panel while it is mounted.
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((value) => !value)}
            className={setupCn(setupTextLinkClass, setupFocusRing)}
            data-testid="import-export-hints-toggle"
          >
            <ChevronRight
              aria-hidden="true"
              className={setupCn(
                'size-[16px] transition-transform motion-reduce:transition-none',
                open && 'rotate-90'
              )}
            />
            {t('import.exportHints.toggle')}
          </button>
        ) : (
          t('import.exportHints.title')
        )}
      </Heading>
      {showSteps && (
        <div id={panelId} className="mt-[12px] space-y-[16px]">
          <p className="text-sm text-muted-foreground">
            {t('import.exportHints.intro')}
          </p>
          <div className="grid gap-[16px] md:grid-cols-2">
            {EXPORT_HINT_SOURCES.map((source) => (
              <div
                key={source.id}
                data-testid={`import-export-hints-${source.id}`}
              >
                <SourceHeading className="text-sm font-semibold text-foreground">
                  {t(`import.exportHints.sources.${source.id}.name`)}
                </SourceHeading>
                <ol className="mt-[6px] list-decimal space-y-[4px] pl-[20px] text-sm text-foreground">
                  {source.steps.map((step) => (
                    <li key={step}>
                      {t(`import.exportHints.sources.${source.id}.${step}`)}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

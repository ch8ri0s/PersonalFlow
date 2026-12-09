// SPDX-License-Identifier: EUPL-1.2
/**
 * The Connect an assistant guide (Story 92.4, UX-DR11): title, lede, the
 * assistant picker and a footer (divider + Back) pinned to the bottom while
 * the list scrolls above it. Rendered inside the Settings shell (same 480px
 * column); the title takes focus on open.
 *
 * Opening and leaving it writes nothing: it only reads the host table rows
 * and the grants. What a pick opens is the caller's (`onPick`).
 */
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { getPlatform } from '../../utils/platform';
import { AssistantPicker } from './AssistantPicker';
import { useAssistantPickerData } from './useAssistantPickerData';
import type { AssistantEntry } from './assistantEntries';

export interface AssistantGuideProps {
  onBack: () => void;
  onPick: (entry: AssistantEntry) => void;
}

export const AssistantGuide = ({ onBack, onPick }: AssistantGuideProps) => {
  const { t } = useTranslation();
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { rows, grants, isLoading } = useAssistantPickerData();

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby={titleId}
      data-testid="assistant-guide"
      className="mx-auto flex w-full max-w-[480px] flex-col"
    >
      <div className="flex flex-col gap-[8px] pb-[24px]">
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="text-setup-step-title text-setup-nav-fg outline-none"
        >
          {t('onboarding.assistant.title')}
        </h2>
        <p className="text-setup-step-lede text-setup-nav-fg-muted">
          {t('onboarding.assistant.lede')}
        </p>
      </div>
      <div aria-busy={isLoading || undefined} className="pb-[16px]">
        {!isLoading && (
          <AssistantPicker
            rows={rows}
            grants={grants}
            platform={getPlatform()}
            onPick={onPick}
            labelledBy={titleId}
          />
        )}
      </div>
      <div
        data-testid="assistant-guide-footer"
        className="sticky bottom-0 border-t border-setup-status-track bg-background py-[16px]"
      >
        <Button type="button" variant="outline" onClick={onBack}>
          {t('onboarding.assistant.back')}
        </Button>
      </div>
    </section>
  );
};

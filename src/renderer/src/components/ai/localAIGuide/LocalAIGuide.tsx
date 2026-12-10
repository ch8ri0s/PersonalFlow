// SPDX-License-Identifier: EUPL-1.2
/**
 * The Set up local AI guide as an in-shell view (Story 91.9, UX-DR11):
 * `h2` title (focused on open), lede, `LocalAIGuideBody` and a `footer`
 * slot pinned under it (Settings passes Back). Same 480px column as the
 * assistant guide.
 *
 * D1: the shell's live region is not rendered yet, so this wrapper owns the
 * guide's one polite region (DW-1170 moves it to the shell region). Each
 * message is keyed by an incrementing id, so the same text twice is
 * announced twice.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LocalAIGuideBody } from './LocalAIGuideBody';

export interface LocalAIGuideProps {
  /** The footer's controls (Settings: Back; no Continue). */
  footer?: ReactNode;
}

interface Announcement {
  id: number;
  text: string;
}

export const LocalAIGuide = ({ footer }: LocalAIGuideProps) => {
  const { t } = useTranslation();
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);

  const announce = useCallback((text: string) => {
    setAnnouncement((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
  }, []);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby={titleId}
      data-testid="local-ai-guide"
      className="mx-auto flex w-full max-w-[480px] flex-col"
    >
      <div className="flex flex-col gap-[8px] pb-[24px]">
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className="text-setup-step-title text-setup-nav-fg outline-none"
        >
          {t('onboarding.localAi.title')}
        </h2>
        <p className="text-setup-step-lede text-setup-nav-fg-muted">
          {t('onboarding.localAi.lede')}
        </p>
      </div>
      <div className="pb-[16px]">
        <LocalAIGuideBody
          announce={announce}
          labelledBy={titleId}
          fallbackFocusRef={titleRef}
        />
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="local-ai-guide-announce"
      >
        {announcement && <span key={announcement.id}>{announcement.text}</span>}
      </div>
      {footer && (
        <div
          data-testid="local-ai-guide-footer"
          className="sticky bottom-0 border-t border-setup-status-track bg-background py-[16px]"
        >
          {footer}
        </div>
      )}
    </section>
  );
};

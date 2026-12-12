// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph pane's text equivalent (Story 93.2): header, legend and caption
 * as DOM text. The legend shows the true stored totals and is not a live
 * region; the caption says the pane is waiting, or how many contacts of the
 * total are drawn when the picture is sampled.
 *
 * Story 93.8: the helper sentences (what step 2 set up, or is setting up)
 * follow the caption, one complete sentence each. They are the pills' text
 * equivalent; like the rest of the caption they are not a live region.
 *
 * `overlay` lays the text over the pane (header top right, legend and
 * caption along the bottom); `inline` stacks it at the end of the left
 * column when the pane is not drawn.
 */
import React from 'react';
import { Trans } from 'react-i18next';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { setupCn } from '../../setup';
import type { OnboardingGraphView } from '../../../types/kg-api-core';
import {
  NO_GRAPH_HELPERS,
  type DrawnGraph,
  type GraphHelperSentence,
  type GraphHelpers,
} from './onboardingGraphModel';

export interface OnboardingGraphTextProps {
  snapshot: OnboardingGraphView | null;
  drawn: DrawnGraph | null;
  variant: 'overlay' | 'inline';
  /** Step 2's helpers (Story 93.8); only `sentences` is read here. */
  helpers?: GraphHelpers;
}

const LegendCount: React.FC<{ i18nKey: string; count: number }> = ({
  i18nKey,
  count,
}) => (
  <span>
    <Trans
      i18nKey={i18nKey}
      count={count}
      values={{ count }}
      components={{
        count: <b className="mr-[4px] text-setup-graph-legend-count" />,
      }}
    />
  </span>
);

/** The caption, then one helper sentence each (Story 93.8). */
const Captions: React.FC<{
  caption: string | null;
  sentences: readonly GraphHelperSentence[];
  overlay: boolean;
}> = ({ caption, sentences, overlay }) => {
  if (!caption && sentences.length === 0) return null;
  return (
    <div
      data-testid="onboarding-graph-captions"
      className={setupCn(
        'flex flex-col gap-y-[2px]',
        overlay && 'items-end text-right'
      )}
    >
      {caption ? <p data-testid="onboarding-graph-caption">{caption}</p> : null}
      {sentences.map((sentence) => (
        <p key={sentence.id} data-testid="onboarding-graph-helper-sentence">
          {sentence.text}
        </p>
      ))}
    </div>
  );
};

export const OnboardingGraphText: React.FC<OnboardingGraphTextProps> = ({
  snapshot,
  drawn,
  variant,
  helpers = NO_GRAPH_HELPERS,
}) => {
  const { t } = useTranslation();
  const contactTotal = snapshot?.contactTotal ?? 0;
  const organisationTotal = snapshot?.organisationTotal ?? 0;
  const drawnContacts = drawn?.contacts.length ?? 0;

  let caption: string | null = null;
  if (contactTotal === 0) caption = t('onboarding.graph.captionWaiting');
  else if (drawnContacts < contactTotal)
    caption = t('onboarding.graph.captionSampled', {
      count: drawnContacts,
      total: contactTotal,
    });

  const overlay = variant === 'overlay';
  return (
    <div
      data-testid={`onboarding-graph-text-${variant}`}
      className={setupCn(
        'text-setup-nav-fg',
        overlay
          ? 'pointer-events-none absolute inset-0'
          : 'flex flex-col gap-[8px]'
      )}
    >
      <p
        className={setupCn(
          'text-setup-graph-header',
          overlay && 'absolute top-[18px] right-[24px] left-[24px] text-right'
        )}
      >
        {t('onboarding.graph.header')}
      </p>
      <div
        data-testid="onboarding-graph-legend"
        className={setupCn(
          'flex flex-wrap items-baseline justify-between gap-x-[16px] gap-y-[4px] text-setup-graph-legend',
          overlay && 'absolute right-[24px] bottom-[18px] left-[24px]'
        )}
      >
        <p className="flex flex-wrap items-baseline gap-x-[12px]">
          <LegendCount
            i18nKey="onboarding.graph.legendContacts"
            count={contactTotal}
          />
          <LegendCount
            i18nKey="onboarding.graph.legendOrganisations"
            count={organisationTotal}
          />
        </p>
        <Captions
          caption={caption}
          sentences={helpers.sentences}
          overlay={overlay}
        />
      </div>
    </div>
  );
};

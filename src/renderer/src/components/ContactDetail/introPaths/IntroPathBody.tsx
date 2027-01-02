// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — the states both intro-path cards share: idle
 * ("Find a way"), loading, no origin, no path, error, and the found path
 * with "Ask {first} first" and its alternatives. A company card adds
 * "to reach {employee}" after the ask-first line.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui';
import { ConnectionPath } from '../../shared/ConnectionPath';
import { AlternatePathSelector } from '../../shared/AlternatePathSelector';
import type { UseAllPathsResult } from '../../../hooks/domain/useAllPaths';
import {
  firstNameOf,
  introRelationLabel,
  introStepHref,
  introStepLabel,
} from './introPathLabels';
import type { IntroPathsView, UseIntroPathsResult } from './useIntroPaths';

interface BodyProps {
  view: IntroPathsView;
  /** Display name of the contact or company. */
  targetName: string;
  intro: UseIntroPathsResult;
  /**
   * Called when "Find a way" or "Try again" starts a search: the pressed
   * button unmounts, so the card moves focus to its heading.
   */
  onSearchStart?: () => void;
}

/** "Mark people you know": the contacts list, where the switch lives. */
const MarkPeopleLink: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Link to="/contacts" className="font-medium text-primary hover:underline">
      {t('introPaths.markPeople')}
    </Link>
  );
};

/** One of the shared states; `found` and company states are rendered apart. */
export const IntroPathBody: React.FC<BodyProps> = ({
  view,
  targetName,
  intro,
  onSearchStart,
}) => {
  const { t } = useTranslation();
  const { paths } = intro;
  const find = (): void => {
    onSearchStart?.();
    intro.find();
  };
  switch (view) {
    case 'idle':
      return (
        <Button type="button" variant="outline" size="sm" onClick={find}>
          {t('introPaths.find')}
        </Button>
      );
    case 'loading':
      return (
        <ConnectionPath entities={[]} relations={[]} found={false} isLoading />
      );
    case 'alreadyKnown':
      return (
        <p className="text-sm text-muted-foreground">
          {t('introPaths.alreadyKnown', { name: targetName })}
        </p>
      );
    case 'noOrigins':
      return (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>{t('introPaths.noOrigins')}</p>
          <MarkPeopleLink />
        </div>
      );
    case 'noPath':
      // Marking more people is the way to open a path (Epic 95, 95.4 AC).
      return (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>{t('introPaths.noPath', { count: 4 })}</p>
          <MarkPeopleLink />
        </div>
      );
    case 'error':
      return (
        <div className="space-y-2">
          <p className="text-sm text-destructive">
            {t('introPaths.errors.searchFailed')}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={find}>
            {t('introPaths.retry')}
          </Button>
        </div>
      );
    default:
      return <IntroPathFound paths={paths} />;
  }
};

/** The selected path; `showReached` adds "to reach {last step}". */
export const IntroPathFound: React.FC<{
  paths: UseAllPathsResult;
  showReached?: boolean;
}> = ({ paths, showReached = false }) => {
  const { t } = useTranslation();
  const first = paths.entities[0];
  const reached = paths.entities[paths.entities.length - 1];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" data-testid="intro-ask-first">
          {first ? t('introPaths.askFirst', { name: firstNameOf(first) }) : ''}
          {showReached && reached && first && reached.id !== first.id
            ? ` ${t('introPaths.company.toReach', { name: reached.name })}`
            : ''}
        </p>
        <AlternatePathSelector
          totalPaths={paths.allPaths.length}
          selectedIndex={paths.selectedPathIndex}
          pathLengths={paths.pathLengths}
          onSelectPath={(index) => void paths.selectPath(index)}
        />
      </div>
      <ConnectionPath
        entities={paths.entities}
        relations={paths.relations}
        found
        degreeOfSeparation={paths.degreeOfSeparation}
        entityHref={introStepHref}
        entityLabel={(_entity, index) =>
          introStepLabel(t, paths.entities, paths.relations, index)
        }
        relationLabel={(relation, fromId) =>
          introRelationLabel(t, relation, fromId)
        }
        hideBookmarkButton
      />
    </div>
  );
};

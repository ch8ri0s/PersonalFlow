// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4 — "How can I reach {name}?" on the contact's Information tab.
 *
 * States: idle ("Find a way"), loading, path(s) with "Ask {first} first"
 * and switching between alternatives, already known, no origin (offers
 * "Mark people you know") and no path within 4 introductions. Each step is
 * a link; a shared-employer hop shows the company as its own linked step.
 * The result is announced in a polite live region; the spinner is
 * decorative.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Route } from 'lucide-react';
import { Button, Card, CardContent, CardHeader } from '../../../ui';
import {
  ConnectionPath,
  type PathEntity,
  type PathRelation,
} from '../../shared/ConnectionPath';
import { AlternatePathSelector } from '../../shared/AlternatePathSelector';
import {
  isPersonRelationType,
  personRelationLabelKey,
} from '../../../../../shared/relations/personRelationTypes';
import { useIntroPaths, type IntroPathsView } from './useIntroPaths';

export interface IntroPathCardProps {
  contactId: string;
  /** Display name of the open contact. */
  contactName: string;
}

/** Profile route of a path step. */
export function introStepHref(entity: PathEntity): string {
  return entity.type === 'Company'
    ? `/companies/${entity.id}`
    : `/contacts/${entity.id}`;
}

/** A relation worded for the step that starts at `fromEntityId`. */
export function introRelationLabel(
  t: TFunction,
  relation: PathRelation,
  fromEntityId: string
): string {
  const fromSide = relation.fromEntityId === fromEntityId;
  if (relation.relationType === 'works_at') {
    return t(fromSide ? 'introPaths.worksAt' : 'introPaths.employs');
  }
  if (isPersonRelationType(relation.relationType)) {
    return t(
      personRelationLabelKey(relation.relationType, fromSide ? 'from' : 'to')
    );
  }
  return relation.relationType;
}

/** A relation as a verb phrase for a sentence ("is a colleague of"). */
export function introRelationSentence(
  t: TFunction,
  relation: PathRelation,
  fromEntityId: string
): string {
  if (!isPersonRelationType(relation.relationType)) {
    return introRelationLabel(t, relation, fromEntityId);
  }
  const side = relation.fromEntityId === fromEntityId ? 'from' : 'to';
  return t(`introPaths.relationSentence.${relation.relationType}.${side}`);
}

const firstNameOf = (entity: PathEntity): string =>
  entity.firstName || entity.name;

/** "Ask Ana Ruiz first. Ana Ruiz knows Ben Ortiz." for the first step. */
function askFirstDescription(
  t: TFunction,
  entities: PathEntity[],
  relations: PathRelation[]
): string {
  const [first, next] = entities;
  if (!first || !next || !relations[0]) return '';
  return t('introPaths.askFirstDescription', {
    name: first.name,
    relation: introRelationSentence(t, relations[0], first.id),
    next: next.name,
  });
}

/** Accessible name of each linked step. */
export function introStepLabel(
  t: TFunction,
  entities: PathEntity[],
  relations: PathRelation[],
  index: number
): string {
  if (index === 0) return askFirstDescription(t, entities, relations);
  const entity = entities[index];
  return t(
    entity.type === 'Company'
      ? 'introPaths.companyStep'
      : 'introPaths.personStep',
    { name: entity.name }
  );
}

/** Text announced in the live region for a settled view. */
function announcement(
  t: TFunction,
  view: IntroPathsView,
  entities: PathEntity[],
  relations: PathRelation[],
  contactName: string
): string {
  switch (view) {
    case 'found':
      return askFirstDescription(t, entities, relations);
    case 'alreadyKnown':
      return t('introPaths.alreadyKnown', { name: contactName });
    case 'noOrigins':
      return t('introPaths.noOrigins');
    case 'noPath':
      return t('introPaths.noPath', { count: 4 });
    case 'error':
      return t('introPaths.errors.searchFailed');
    default:
      return '';
  }
}

interface BodyProps {
  view: IntroPathsView;
  contactName: string;
  intro: ReturnType<typeof useIntroPaths>;
}

const IntroPathBody: React.FC<BodyProps> = ({ view, contactName, intro }) => {
  const { t } = useTranslation();
  const { paths, find } = intro;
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
          {t('introPaths.alreadyKnown', { name: contactName })}
        </p>
      );
    case 'noOrigins':
      return (
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>{t('introPaths.noOrigins')}</p>
          <Link
            to="/contacts"
            className="font-medium text-primary hover:underline"
          >
            {t('introPaths.markPeople')}
          </Link>
        </div>
      );
    case 'noPath':
      return (
        <p className="text-sm text-muted-foreground">
          {t('introPaths.noPath', { count: 4 })}
        </p>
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

const IntroPathFound: React.FC<{
  paths: ReturnType<typeof useIntroPaths>['paths'];
}> = ({ paths }) => {
  const { t } = useTranslation();
  const first = paths.entities[0];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" data-testid="intro-ask-first">
          {first ? t('introPaths.askFirst', { name: firstNameOf(first) }) : ''}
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

export const IntroPathCard: React.FC<IntroPathCardProps> = ({
  contactId,
  contactName,
}) => {
  const { t } = useTranslation();
  const intro = useIntroPaths(contactId);
  const { view, paths } = intro;
  // Nothing is announced before the user asks: a profile load stays quiet.
  const announced = intro.requested
    ? announcement(t, view, paths.entities, paths.relations, contactName)
    : '';

  return (
    <Card data-testid="intro-path-card">
      <CardHeader className="flex flex-row items-center gap-2">
        <Route className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-lg font-semibold">
          {t('introPaths.title', { name: contactName })}
        </h2>
      </CardHeader>
      <CardContent className="space-y-2">
        <IntroPathBody view={view} contactName={contactName} intro={intro} />
        <div role="status" aria-live="polite" className="sr-only">
          {announced}
        </div>
      </CardContent>
    </Card>
  );
};

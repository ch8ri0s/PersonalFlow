// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — "How can I reach {name}?" on the contact's
 * Information tab, and "How can I reach someone at {org}?" on the company's
 * Contacts tab.
 *
 * States: idle ("Find a way"), loading, path(s) with "Ask {first} first"
 * and switching between alternatives, already known, no origin (offers
 * "Mark people you know") and no path within 4 introductions. A company
 * adds its known employees ("You already know {name} there"), the employee
 * each path reaches, and "no current employees". Each step is a link; a
 * shared-employer hop shows the company as its own linked step. The result
 * is announced in a polite live region; the spinner is decorative.
 * "Find a way" and "Try again" unmount when pressed, so focus moves to the
 * card heading instead of falling to the page.
 */
import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Route } from 'lucide-react';
import { Card, CardContent, CardHeader } from '../../../ui';
import type { UseAllPathsResult } from '../../../hooks/domain/useAllPaths';
import { IntroPathBody } from './IntroPathBody';
import { CompanyIntroPathBody } from './CompanyIntroPathBody';
import { askFirstDescription } from './introPathLabels';
import {
  useCompanyIntroPaths,
  useIntroPaths,
  type IntroPathTargetKind,
  type IntroPathsView,
  type UseIntroPathsResult,
} from './useIntroPaths';

/** Whom the card finds a way to. */
export interface IntroPathTarget {
  kind: IntroPathTargetKind;
  id: string;
  /** Display name of the open contact or company. */
  name: string;
}

export interface IntroPathCardProps {
  target: IntroPathTarget;
}

/** "You already know Cleo Diaz there." or "… 3 people at Acme." */
function knownSentence(
  t: TFunction,
  paths: UseAllPathsResult,
  org: string
): string {
  const count = paths.knownEmployeeCount;
  const known = paths.knownEmployees[0];
  if (count === 0 || !known) return '';
  if (count === 1) {
    return `${t('introPaths.company.knownEmployee', { name: known.name, org })}.`;
  }
  return t('introPaths.company.knownCount', { count, org });
}

/**
 * "You already know Cleo Diaz there. Ask Ana Ruiz first to reach Ben
 * Ortiz." for a company: the known employees, then the best path.
 */
function companyFound(
  t: TFunction,
  paths: UseAllPathsResult,
  org: string
): string {
  const first = paths.entities[0];
  const reached = paths.entities[paths.entities.length - 1];
  const parts = [
    knownSentence(t, paths, org),
    paths.found && first && reached && first.id !== reached.id
      ? t('introPaths.company.askFirstToReach', {
          name: first.name,
          employee: reached.name,
        })
      : '',
  ];
  return parts.filter(Boolean).join(' ');
}

/** Text announced in the live region for a settled view. */
function announcement(
  t: TFunction,
  view: IntroPathsView,
  target: IntroPathTarget,
  paths: UseAllPathsResult
): string {
  switch (view) {
    case 'found':
      return target.kind === 'company'
        ? companyFound(t, paths, target.name)
        : askFirstDescription(t, paths.entities, paths.relations);
    case 'alreadyKnown':
      return t('introPaths.alreadyKnown', { name: target.name });
    case 'noOrigins':
      return t('introPaths.noOrigins');
    case 'noEmployees':
      return t('introPaths.company.noEmployees', { name: target.name });
    case 'noPath':
      return t('introPaths.noPath', { count: 4 });
    case 'error':
      return t('introPaths.errors.searchFailed');
    default:
      return '';
  }
}

const IntroPathShell: React.FC<{
  target: IntroPathTarget;
  intro: UseIntroPathsResult;
  /** The body; `onSearchStart` moves focus to the card heading. */
  children: (onSearchStart: () => void) => React.ReactNode;
}> = ({ target, intro, children }) => {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = useCallback(() => headingRef.current?.focus(), []);
  // Nothing is announced before the user asks: a profile load stays quiet.
  const announced = intro.requested
    ? announcement(t, intro.view, target, intro.paths)
    : '';
  const title =
    target.kind === 'company'
      ? t('introPaths.company.title', { name: target.name })
      : t('introPaths.title', { name: target.name });
  return (
    <Card data-testid="intro-path-card">
      <CardHeader className="flex flex-row items-center gap-2">
        <Route className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold focus:outline-none"
        >
          {title}
        </h2>
      </CardHeader>
      <CardContent className="space-y-2">
        {children(focusHeading)}
        <div role="status" aria-live="polite" className="sr-only">
          {announced}
        </div>
      </CardContent>
    </Card>
  );
};

const ContactIntroPathCard: React.FC<IntroPathCardProps> = ({ target }) => {
  const intro = useIntroPaths(target.id);
  return (
    <IntroPathShell target={target} intro={intro}>
      {(onSearchStart) => (
        <IntroPathBody
          view={intro.view}
          targetName={target.name}
          intro={intro}
          onSearchStart={onSearchStart}
        />
      )}
    </IntroPathShell>
  );
};

const CompanyIntroPathCard: React.FC<IntroPathCardProps> = ({ target }) => {
  const intro = useCompanyIntroPaths(target.id);
  return (
    <IntroPathShell target={target} intro={intro}>
      {(onSearchStart) => (
        <CompanyIntroPathBody
          companyName={target.name}
          intro={intro}
          onSearchStart={onSearchStart}
        />
      )}
    </IntroPathShell>
  );
};

export const IntroPathCard: React.FC<IntroPathCardProps> = ({ target }) =>
  target.kind === 'company' ? (
    <CompanyIntroPathCard target={target} />
  ) : (
    <ContactIntroPathCard target={target} />
  );

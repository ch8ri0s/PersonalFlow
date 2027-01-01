// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.5 — the body of "How can I reach someone at {org}?": the
 * employees the user already knows come first ("You already know {name}
 * there", each a link), then the path to an employee ("Ask {first} first
 * to reach {employee}"), or the no-employees state.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { PathEntity } from '../../shared/ConnectionPath';
import { IntroPathBody, IntroPathFound } from './IntroPathBody';
import { introStepHref } from './introPathLabels';
import type { UseIntroPathsResult } from './useIntroPaths';

/** At most 5 known rows (each a link), then "and {count} more". */
const KnownEmployees: React.FC<{
  employees: PathEntity[];
  total: number;
  companyName: string;
}> = ({ employees, total, companyName }) => {
  const { t } = useTranslation();
  if (employees.length === 0) return null;
  const more = total - employees.length;
  return (
    <ul className="space-y-1 text-sm" data-testid="intro-known-employees">
      {employees.map((employee) => (
        <li key={employee.id}>
          <Link
            to={introStepHref(employee)}
            className="font-medium text-primary hover:underline"
          >
            {t('introPaths.company.knownEmployee', {
              name: employee.name,
              org: companyName,
            })}
          </Link>
        </li>
      ))}
      {more > 0 ? (
        <li className="text-muted-foreground">
          {t('introPaths.company.moreKnown', { count: more })}
        </li>
      ) : null}
    </ul>
  );
};

export const CompanyIntroPathBody: React.FC<{
  companyName: string;
  intro: UseIntroPathsResult;
  /** "Find a way" / "Try again" started a search (focus the heading). */
  onSearchStart?: () => void;
}> = ({ companyName, intro, onSearchStart }) => {
  const { t } = useTranslation();
  const { view, paths } = intro;
  if (view === 'noEmployees') {
    return (
      <p className="text-sm text-muted-foreground">
        {t('introPaths.company.noEmployees', { name: companyName })}
      </p>
    );
  }
  if (view !== 'found') {
    return (
      <IntroPathBody
        view={view}
        targetName={companyName}
        intro={intro}
        onSearchStart={onSearchStart}
      />
    );
  }
  const showsPaths = paths.found && paths.allPaths.length > 0;
  return (
    <div className="space-y-3">
      <KnownEmployees
        employees={paths.knownEmployees}
        total={paths.knownEmployeeCount}
        companyName={companyName}
      />
      {showsPaths ? <IntroPathFound paths={paths} showReached /> : null}
    </div>
  );
};

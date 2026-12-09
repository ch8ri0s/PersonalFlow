// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's interim content (Story 93.1): today's three path buttons, same
 * `data-testid`s, until Story 93.3 / 89.2 replace them with the supported
 * ways in (Apple Contacts, Import a file, Create a contact).
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, UserPlus } from 'lucide-react';
import { LinkedInIcon } from '../../components/icons/LinkedInIcon';
import { useTranslation } from '../../hooks/app/useTranslation';
import { setupCn, setupFocusRing, setupText } from '../../components/setup';

type PathIcon = React.ComponentType<{
  className?: string;
  'aria-hidden'?: boolean | 'true';
}>;

interface PathButtonProps {
  testId: string;
  route: string;
  icon: PathIcon;
  title: string;
  description: string;
}

const PathButton: React.FC<PathButtonProps> = ({
  testId,
  route,
  icon: Icon,
  title,
  description,
}) => {
  const navigate = useNavigate();
  return (
    <li>
      <button
        type="button"
        data-testid={testId}
        aria-label={title}
        onClick={() => navigate(route)}
        className={setupCn(
          'flex w-full items-start gap-[12px] rounded-setup-lg border border-setup-pill-border bg-setup-card p-[12px] text-left',
          setupFocusRing
        )}
      >
        <span className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-setup-md bg-setup-icon-tile-bg">
          <Icon
            className="h-[18px] w-[18px] text-setup-nav-fg"
            aria-hidden="true"
          />
        </span>
        <span className="flex flex-col gap-[2px]">
          <span className={setupText.rowTitle}>{title}</span>
          <span className={setupText.rowDetail}>{description}</span>
        </span>
      </button>
    </li>
  );
};

export const WelcomePathButtons: React.FC = () => {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-col gap-[8px]" data-story="93.3">
      <PathButton
        testId="welcome-path-gmail"
        route="/onboarding/gmail"
        icon={Mail}
        title={t('onboarding.welcome.gmailPath.title')}
        description={t('onboarding.welcome.gmailPath.description')}
      />
      <PathButton
        testId="welcome-path-linkedin"
        route="/onboarding/linkedin"
        icon={LinkedInIcon}
        title={t('onboarding.welcome.linkedinPath.title')}
        description={t('onboarding.welcome.linkedinPath.description')}
      />
      <PathButton
        testId="welcome-path-manual"
        route="/onboarding/manual"
        icon={UserPlus}
        title={t('onboarding.welcome.manualPath.title')}
        description={t('onboarding.welcome.manualPath.description')}
      />
    </ul>
  );
};

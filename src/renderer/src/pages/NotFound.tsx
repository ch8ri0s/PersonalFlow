// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageHeader from '../components/molecules/PageHeader';
import { Button } from '../ui';

const NotFound: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      className="flex flex-col gap-6 p-6 h-full"
      data-testid="page-not-found"
    >
      <PageHeader
        title={t('notFound.title')}
        description={t('notFound.description')}
        data-testid="page-not-found-header"
      />
      <div
        className="flex flex-col items-center justify-center flex-1"
        data-testid="page-not-found-content"
      >
        <Button asChild className="mt-4" data-testid="page-not-found-home-link">
          <Link to="/">{t('notFound.goHome')}</Link>
        </Button>
      </div>
    </div>
  );
};

export { NotFound };
export default NotFound;

// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageHeader from '../components/molecules/PageHeader';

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
        <Link
          to="/"
          className="mt-4 px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-500"
          data-testid="page-not-found-home-link"
        >
          {t('notFound.goHome')}
        </Link>
      </div>
    </div>
  );
};

export { NotFound };
export default NotFound;

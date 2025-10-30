import React from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import PageHeader from '../components/molecules/PageHeader';

const NotFound: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-6 p-6 h-full">
      <PageHeader title={t('notFound.title')} description={t('notFound.description')} />
      <div className="flex flex-col items-center justify-center flex-1">
        <Link to="/" className="mt-4 px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-500">
          {t('notFound.goHome')}
        </Link>
      </div>
    </div>
  );
};

export { NotFound };
export default NotFound; 
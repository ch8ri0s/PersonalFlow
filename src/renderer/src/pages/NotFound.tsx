import React from 'react';
import { Link } from 'react-router';
import PageHeader from '../components/molecules/PageHeader';

const NotFound: React.FC = () => {
  return (
    <div className="flex flex-col gap-6 p-6 h-full">
      <PageHeader title="Page not found" description="Sorry, the page you are looking for does not exist." />
      <div className="flex flex-col items-center justify-center flex-1">
        <Link to="/" className="mt-4 px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-500">
          Go Home
        </Link>
      </div>
    </div>
  );
};

export { NotFound };
export default NotFound; 
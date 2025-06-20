import React from 'react';
import { Link } from 'react-router-dom';

export const NotFound: React.FC = () => {
  return (
    <div className="flex flex-col items-center justify-center h-full">
      <h1 className="text-4xl font-bold">404 - Not Found</h1>
      <p className="mt-4 text-lg">Sorry, the page you are looking for does not exist.</p>
      <Link to="/" className="mt-8 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-700">
        Go Home
      </Link>
    </div>
  );
}; 
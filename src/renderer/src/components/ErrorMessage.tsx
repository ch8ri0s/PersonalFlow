import React from 'react';
import { useTranslation } from '../hooks/useTranslation';

interface ErrorMessageProps {
  message: string;
}

export const ErrorMessage: React.FC<ErrorMessageProps> = ({ message }) => {
  const { tErrors } = useTranslation();

  return (
    <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative" role="alert">
      <strong className="font-bold">{tErrors('error')}</strong>
      <span className="block sm:inline"> {message}</span>
    </div>
  );
}; 
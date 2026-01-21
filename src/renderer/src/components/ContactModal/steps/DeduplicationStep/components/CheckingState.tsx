/**
 * CheckingState Component
 * Displays progress indicator while checking for duplicates
 */
import React from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, Progress } from '../../../../ui';

interface CheckingStateProps {
  progress: number;
}

export const CheckingState: React.FC<CheckingStateProps> = ({ progress }) => {
  const { t } = useTranslation();

  return (
    <motion.div
      key="checking"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <Card>
        <CardContent className="py-8">
          <div className="text-center space-y-4">
            <div data-testid="duplicate-check-spinner">
              <Loader2 className="w-12 h-12 mx-auto animate-spin text-blue-500" />
            </div>
            <h3 className="text-lg font-semibold">
              {t('contacts.checkingDuplicates')}
            </h3>
            <p className="text-gray-600">{t('contacts.searchingContacts')}</p>
            <div className="max-w-xs mx-auto">
              <Progress
                value={progress}
                className="h-2"
                role="progressbar"
                aria-label="Duplicate check progress"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              />
            </div>
            <div aria-live="polite" aria-atomic="true" className="sr-only">
              {t('contacts.duplicateCheckingProgress')}, {progress}%{' '}
              {t('common.progress')}
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
};

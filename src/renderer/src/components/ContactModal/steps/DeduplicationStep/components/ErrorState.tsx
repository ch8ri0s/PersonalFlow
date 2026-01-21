/**
 * ErrorState Component
 * Displays error message with retry and skip options
 */
import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardContent } from '../../../../ui';

interface ErrorStateProps {
  error: string | null;
  onRetry: () => void;
  onSkip: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  error,
  onRetry,
  onSkip,
}) => {
  const { t } = useTranslation();

  return (
    <motion.div
      key="error"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
    >
      <Card className="border-red-200 bg-red-50">
        <CardContent className="py-6">
          <div className="text-center space-y-4">
            <AlertTriangle className="w-12 h-12 mx-auto text-red-500" />
            <h3 className="text-lg font-semibold text-red-800">
              {t('contacts.unableToCheckDuplicates')}
            </h3>
            <p className="text-red-700">{error}</p>

            <div className="flex space-x-3 justify-center">
              <Button variant="outline" onClick={onRetry}>
                {t('contacts.retry')}
              </Button>
              <Button onClick={onSkip}>
                {t('contacts.skipDuplicateCheck')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
};

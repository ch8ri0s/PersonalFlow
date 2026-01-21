/**
 * NoDuplicatesState Component
 * Displays success message when no duplicates are found
 */
import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, Badge } from '../../../../ui';
import { DuplicateCheckResult } from '../types';

interface NoDuplicatesStateProps {
  result: DuplicateCheckResult | null;
}

export const NoDuplicatesState: React.FC<NoDuplicatesStateProps> = ({
  result,
}) => {
  const { t } = useTranslation();

  return (
    <motion.div
      key="no-duplicates"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      data-testid="no-duplicates-success"
    >
      <Card className="border-green-200 bg-green-50">
        <CardContent className="py-8">
          <div className="text-center space-y-4">
            <CheckCircle className="w-16 h-16 mx-auto text-green-500" />
            <h3 className="text-lg font-semibold text-green-800">
              {t('contacts.noDuplicatesFound')}
            </h3>
            <p className="text-green-700">{t('contacts.contactIsUnique')}</p>

            {result && (
              <div className="flex items-center justify-center space-x-2 mt-2">
                <Badge className="bg-green-100 text-green-800 px-2 py-1">
                  {result.confidence}% {t('intelligence.confidence')}
                </Badge>
                {result.reasoning && (
                  <Badge variant="outline" className="text-xs">
                    {t('contacts.aiVerified')}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
};

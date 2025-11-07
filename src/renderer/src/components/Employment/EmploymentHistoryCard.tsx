import React from 'react';
import { Card, CardContent, CardHeader } from '../../ui';
import { Briefcase } from 'lucide-react';

interface EmploymentHistoryCardProps {
  contactId: string;
  t: (key: string) => string;
}

export const EmploymentHistoryCard: React.FC<EmploymentHistoryCardProps> = ({
  t,
}) => {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold">{t('contacts.employmentHistory')}</h2>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8">
          <Briefcase className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            {t('contacts.noEmploymentHistory')}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

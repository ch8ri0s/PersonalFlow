// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent, CardHeader } from '../../ui';
import { MessageSquare } from 'lucide-react';

interface InteractionTimelineProps {
  contactId: string;
  t: (key: string) => string;
}

export const InteractionTimeline: React.FC<InteractionTimelineProps> = ({
  t,
}) => {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold">
          {t('contacts.interactionTimeline')}
        </h2>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8">
          <MessageSquare className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm text-muted-foreground">
            {t('contacts.noInteractions')}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

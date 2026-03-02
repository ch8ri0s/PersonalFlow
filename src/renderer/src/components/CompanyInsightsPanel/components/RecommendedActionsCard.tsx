// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, Users, Brain, Clock, Lightbulb } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';
import { Button } from '../../../ui';
import type { CompanyInsight } from '../types';

interface RecommendedActionsCardProps {
  companyName: string;
  contacts: any[];
  observations: any[];
  insights: CompanyInsight[];
}

export const RecommendedActionsCard: React.FC<RecommendedActionsCardProps> = ({
  companyName,
  contacts,
  observations,
  insights,
}) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle className="h-5 w-5" />
          Recommended Actions
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {contacts.length === 0 && (
            <Button variant="outline" className="w-full justify-start">
              <Users className="h-4 w-4 mr-2" />
              Add first contact from {companyName}
            </Button>
          )}

          {observations.length === 0 && (
            <Button variant="outline" className="w-full justify-start">
              <Brain className="h-4 w-4 mr-2" />
              Research and add company insights
            </Button>
          )}

          {contacts.length > 0 && contacts.every((c) => !c.email) && (
            <Button variant="outline" className="w-full justify-start">
              <Clock className="h-4 w-4 mr-2" />
              Update contact information
            </Button>
          )}

          {insights.filter((i) => i.actionable && i.priority === 'high')
            .length > 0 && (
            <Button variant="outline" className="w-full justify-start">
              <Lightbulb className="h-4 w-4 mr-2" />
              Address high-priority insights
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

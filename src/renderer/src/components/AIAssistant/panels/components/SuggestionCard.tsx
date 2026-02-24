// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Eye, Download, Filter, Calendar, Zap } from 'lucide-react';
import { Card, CardContent, Button } from '../../../../ui';

interface ReportSuggestion {
  id: string;
  type: 'drill_down' | 'comparison' | 'export' | 'schedule' | 'filter';
  title: string;
  description: string;
  action: string;
  confidence: number;
}

interface SuggestionCardProps {
  suggestion: ReportSuggestion;
  onExecute: (suggestion: ReportSuggestion) => void;
  isGenerating: boolean;
}

const getSuggestionIcon = (type: string): React.ReactElement => {
  switch (type) {
    case 'drill_down':
      return <Eye className="h-4 w-4" />;
    case 'export':
      return <Download className="h-4 w-4" />;
    case 'filter':
      return <Filter className="h-4 w-4" />;
    case 'schedule':
      return <Calendar className="h-4 w-4" />;
    default:
      return <Zap className="h-4 w-4" />;
  }
};

export const SuggestionCard: React.FC<SuggestionCardProps> = ({
  suggestion,
  onExecute,
  isGenerating,
}) => (
  <Card className="hover:shadow-sm transition-shadow">
    <CardContent className="p-3">
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2">
          {getSuggestionIcon(suggestion.type)}
          <span className="text-sm font-medium">{suggestion.title}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {Math.round(suggestion.confidence * 100)}%
        </span>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        {suggestion.description}
      </p>
      <div className="flex justify-between items-center">
        <span className="text-xs text-muted-foreground">
          {suggestion.action}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onExecute(suggestion)}
          disabled={isGenerating}
          className="h-6 px-2 text-xs"
        >
          Execute
        </Button>
      </div>
    </CardContent>
  </Card>
);

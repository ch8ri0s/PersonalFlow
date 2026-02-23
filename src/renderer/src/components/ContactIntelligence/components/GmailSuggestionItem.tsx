// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building, UserPlus, Mail, ExternalLink, User } from 'lucide-react';
import {
  Button,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
} from '../../../ui';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import {
  formatDate,
  formatFrequency,
  getRelevanceScoreClass,
  formatRelevanceScore,
} from '../utils/gmailHelpers';

interface GmailSuggestionItemProps {
  suggestion: ContactSuggestion;
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onReject: (suggestion: ContactSuggestion) => void;
}

const getSourceIcon = (source: string) => {
  switch (source) {
    case 'gmail':
      return <Mail className="h-4 w-4" />;
    case 'calendar':
      return <Building className="h-4 w-4" />;
    case 'linkedin':
      return <ExternalLink className="h-4 w-4" />;
    default:
      return <User className="h-4 w-4" />;
  }
};

export const GmailSuggestionItem: React.FC<GmailSuggestionItemProps> = ({
  suggestion,
  onContactClick,
  onAddContact,
  onReject,
}) => {
  return (
    <div
      className="border border-border rounded-[var(--radius-lg)] p-4 hover:bg-blue-accent transition-colors"
      data-llm-enhanced={!!suggestion.relevanceScore}
      data-testid={`gmail-suggestion-${suggestion.id}`}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-start space-x-3 flex-1">
          <Avatar className="h-10 w-10">
            <AvatarImage src="" />
            <AvatarFallback>
              {suggestion.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0">
            <div className="flex items-center space-x-2 mb-1">
              <button
                className="text-sm font-medium truncate text-left hover:text-blue-primary"
                onClick={() => onContactClick(suggestion)}
                data-testid={`gmail-suggestion-${suggestion.id}-name-button`}
              >
                {suggestion.name}
              </button>
              {suggestion.relevanceScore && (
                <Badge
                  className={`text-xs relevance-score ${getRelevanceScoreClass(suggestion.relevanceScore)}`}
                >
                  {formatRelevanceScore(suggestion.relevanceScore)}
                </Badge>
              )}
              <div className="flex items-center text-muted-foreground">
                {getSourceIcon(suggestion.source)}
              </div>
            </div>

            <div className="text-xs text-muted-foreground space-y-1">
              <p className="truncate">{suggestion.email}</p>
              {suggestion.additionalData?.company && (
                <p className="truncate flex items-center">
                  <Building className="h-3 w-3 mr-1" />
                  {suggestion.additionalData.company}
                </p>
              )}
              {suggestion.relationshipType && (
                <p className="text-[var(--color-brand-600)]">
                  Relationship: {suggestion.relationshipType}
                </p>
              )}
              <p>{formatFrequency(suggestion.frequency, suggestion.source)}</p>
              <p>Last contact: {formatDate(suggestion.lastContact)}</p>
              <p className="flex items-center">From {suggestion.source}</p>
              {suggestion.analysisMetadata?.keyIndicators &&
                suggestion.analysisMetadata.keyIndicators.length > 0 && (
                  <p className="text-[var(--color-brand-700)]">
                    Key:{' '}
                    {suggestion.analysisMetadata.keyIndicators
                      .slice(0, 2)
                      .join(', ')}
                  </p>
                )}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2 ml-4">
          <button
            className="text-[var(--color-red-600)] hover:text-[var(--color-red-700)] p-1"
            onClick={() => onReject(suggestion)}
            aria-label="Reject suggestion"
            data-testid={`gmail-suggestion-${suggestion.id}-reject-button`}
          >
            ❌
          </button>

          <Button
            size="sm"
            onClick={() => onAddContact(suggestion)}
            data-testid={`gmail-suggestion-${suggestion.id}-add-button`}
          >
            <UserPlus className="h-3 w-3 mr-1" />
            {suggestion.suggestedAction === 'high_priority_add'
              ? 'Priority Add'
              : 'Add'}
          </Button>
        </div>
      </div>
    </div>
  );
};

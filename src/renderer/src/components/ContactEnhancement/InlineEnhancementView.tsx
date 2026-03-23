// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent } from '../../ui';
import { Contact } from '../../types/contacts';
import { useContactEnhancement } from './hooks/useContactEnhancement';
import { useFieldSelection } from './hooks/useFieldSelection';
import { EnhancementLoadingView } from './components/EnhancementLoadingView';
import { EnhancementErrorView } from './components/EnhancementErrorView';
import { EnhancementEmptyView } from './components/EnhancementEmptyView';
import { EnhancementHeader } from './components/EnhancementHeader';
import { EnhancementFooter } from './components/EnhancementFooter';
import { SuggestionCard } from './components/SuggestionCard';

const getSuggestionsTestId = (dataTestId?: string): string =>
  dataTestId ? `${dataTestId}-suggestions` : 'inline-enhancement-suggestions';

interface InlineEnhancementViewProps {
  contact: Contact;
  onApplyChanges: (changes: Record<string, any>) => void;
  onCancel: () => void;
  'data-testid'?: string;
}

const InlineEnhancementView: React.FC<InlineEnhancementViewProps> = ({
  contact,
  onApplyChanges,
  onCancel,
  'data-testid': dataTestId,
}) => {
  const { enhancementData, loading, error, enhanceContact } =
    useContactEnhancement(contact);
  const {
    acceptedFields,
    rejectedFields,
    handleFieldAccept,
    handleFieldReject,
    acceptAllFields,
    buildChanges,
  } = useFieldSelection();

  const handleApplyChanges = () => {
    if (!enhancementData) return;
    const changes = buildChanges(enhancementData);
    onApplyChanges(changes);
  };

  const handleAcceptAll = () => {
    if (!enhancementData) return;
    acceptAllFields(enhancementData);
  };

  if (loading) {
    return <EnhancementLoadingView dataTestId={dataTestId} />;
  }

  if (error) {
    return (
      <EnhancementErrorView
        error={error}
        onRetry={enhanceContact}
        dataTestId={dataTestId}
      />
    );
  }

  if (!enhancementData || enhancementData.suggestions.length === 0) {
    return <EnhancementEmptyView onClose={onCancel} dataTestId={dataTestId} />;
  }

  return (
    <Card
      data-testid={dataTestId || 'inline-enhancement'}
      className="mb-6 border-action-primary bg-action-accent"
    >
      <CardContent className="p-6">
        <EnhancementHeader
          enhancementData={enhancementData}
          onRefresh={enhanceContact}
          dataTestId={dataTestId}
        />

        <div
          data-testid={getSuggestionsTestId(dataTestId)}
          className="space-y-4 mb-6"
        >
          {enhancementData.suggestions.map((suggestion, index) => (
            <SuggestionCard
              key={`${suggestion.field}-${index}`}
              suggestion={suggestion}
              index={index}
              isAccepted={Boolean(acceptedFields[suggestion.field])}
              isRejected={Boolean(rejectedFields[suggestion.field])}
              onAccept={handleFieldAccept}
              onReject={handleFieldReject}
              dataTestId={dataTestId}
            />
          ))}
        </div>

        <EnhancementFooter
          enhancementData={enhancementData}
          acceptedFields={acceptedFields}
          onCancel={onCancel}
          onAcceptAll={handleAcceptAll}
          onApply={handleApplyChanges}
          dataTestId={dataTestId}
        />
      </CardContent>
    </Card>
  );
};

export default InlineEnhancementView;

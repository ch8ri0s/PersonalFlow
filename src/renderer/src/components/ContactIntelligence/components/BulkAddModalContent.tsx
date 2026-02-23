// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import type { ContactFormData } from '../utils/bulkAddHelpers';
import { BulkContactItem } from './BulkContactItem';
import { useTranslation } from '../../../hooks';

interface BulkAddModalContentProps {
  suggestions: ContactSuggestion[];
  contactsData: Record<string, ContactFormData>;
  excludedSuggestions: Set<string>;
  error: string | null;
  includedCount: number;
  handleInputChange: (
    suggestionId: string,
    field: keyof ContactFormData,
    value: string
  ) => void;
  handleExcludeToggle: (suggestionId: string, excluded: boolean) => void;
}

export const BulkAddModalContent: React.FC<BulkAddModalContentProps> = ({
  suggestions,
  contactsData,
  excludedSuggestions,
  error,
  includedCount,
  handleInputChange,
  handleExcludeToggle,
}) => {
  const { tIntelligence } = useTranslation();

  return (
    <div className="modal-content" data-testid="modal-bulk-add-content">
      {error && (
        <div
          className="error-message"
          data-testid="modal-bulk-add-error-message"
        >
          {error.split('\n').map((line, index) => (
            <div key={index}>{line}</div>
          ))}
        </div>
      )}

      <div className="bulk-controls" data-testid="modal-bulk-add-controls">
        <p className="bulk-summary" data-testid="modal-bulk-add-summary">
          {tIntelligence('reviewAndEdit', {
            included: includedCount,
            total: suggestions.length,
          })}
        </p>
      </div>

      <div className="contacts-list" data-testid="modal-bulk-add-contacts-list">
        {suggestions.map((suggestion) => (
          <BulkContactItem
            key={suggestion.id}
            suggestion={suggestion}
            contactData={contactsData[suggestion.id] || {}}
            isExcluded={excludedSuggestions.has(suggestion.id)}
            onExcludeToggle={(excluded) =>
              handleExcludeToggle(suggestion.id, excluded)
            }
            onInputChange={(field: keyof ContactFormData, value: string) =>
              handleInputChange(suggestion.id, field, value)
            }
          />
        ))}
      </div>
    </div>
  );
};

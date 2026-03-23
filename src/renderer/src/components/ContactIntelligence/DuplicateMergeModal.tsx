// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { Dialog, DialogContent } from '../../ui';
import { useTranslation } from '../../hooks';
import { getFieldValue } from './utils/duplicateMergeHelpers';
import { MergeModalHeader } from './components/MergeModalHeader';
import { MergeModalContent } from './components/MergeModalContent';
import { MergeModalFooter } from './components/MergeModalFooter';

interface ContactMergeData {
  id: string;
  primaryContact: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    created_at: string;
    updated_at: string;
  };
  duplicateContact: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    created_at: string;
    updated_at: string;
  };
  suggestedMerge: {
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    keepHistory: boolean;
  };
  conflictFields: string[];
  confidence: number;
}

interface DuplicateMergeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mergeData: ContactMergeData | null;
  onConfirmMerge: (
    mergeData: ContactMergeData,
    customMerge?: any
  ) => Promise<void>;
  loading?: boolean;
}

const DuplicateMergeModal: React.FC<DuplicateMergeModalProps> = ({
  open,
  onOpenChange,
  mergeData,
  onConfirmMerge,
  loading = false,
}) => {
  const { tIntelligence, tContacts, tCommon } = useTranslation();
  const [customMerge, setCustomMerge] = useState<any>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!mergeData) return null;

  const {
    primaryContact,
    duplicateContact,
    suggestedMerge,
    conflictFields,
    confidence,
  } = mergeData;

  const handleConfirmMerge = async () => {
    await onConfirmMerge(mergeData, customMerge);
    onOpenChange(false);
  };

  const handleFieldSelection = (
    field: string,
    source: 'primary' | 'duplicate'
  ) => {
    setCustomMerge((prev: any) => ({
      ...prev,
      [field]: getFieldValue(
        source === 'primary' ? primaryContact : duplicateContact,
        field
      ),
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-full max-w-4xl max-h-[90vh]"
        data-testid="modal-duplicate-merge-container"
      >
        <MergeModalHeader
          confidence={confidence}
          conflictCount={conflictFields.length}
          tIntelligence={tIntelligence}
        />

        <MergeModalContent
          primaryContact={primaryContact}
          duplicateContact={duplicateContact}
          suggestedMerge={suggestedMerge}
          conflictFields={conflictFields}
          customMerge={customMerge}
          showAdvanced={showAdvanced}
          onFieldSelection={handleFieldSelection}
          onToggleAdvanced={() => setShowAdvanced(!showAdvanced)}
          tIntelligence={tIntelligence}
          tContacts={tContacts}
        />

        <MergeModalFooter
          loading={loading}
          onCancel={() => onOpenChange(false)}
          onConfirm={handleConfirmMerge}
          tIntelligence={tIntelligence}
          tCommon={tCommon}
        />
      </DialogContent>
    </Dialog>
  );
};

export default DuplicateMergeModal;

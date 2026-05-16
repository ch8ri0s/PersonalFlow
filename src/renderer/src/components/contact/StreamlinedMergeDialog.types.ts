// SPDX-License-Identifier: EUPL-1.2
import type { StreamlinedContactData } from '../../types/streamlinedContact';

// Interface for duplicate contact data passed to the merge dialog
export interface DatabaseContact {
  id: string;
  name: string;
  confidence: number;
  firstName?: string;
  lastName?: string;
  jobTitle?: string;
  company?: string;
  notes?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  emails?: Array<{ email: string; isPrimary?: boolean }>;
  phones?: Array<{ phone: string; isPrimary?: boolean; type?: string }>;
}

export interface StreamlinedMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: DatabaseContact;
  newContactData: StreamlinedContactData;
  onMergeComplete: (mergedData: StreamlinedContactData) => void;
  onSkip: () => void;
}

export interface FieldSelections {
  [key: string]: 'primary' | 'secondary';
}

export interface MergeField {
  fieldName: string;
  label: string;
  primaryValue: any;
  secondaryValue: any;
  type: 'text' | 'array';
}

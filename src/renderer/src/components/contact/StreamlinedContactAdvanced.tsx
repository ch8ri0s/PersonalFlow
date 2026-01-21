import React from 'react';
import { Input, Label, Textarea, Switch } from '../ui';
import type { UseStreamlinedContactFormReturn } from '../../hooks/domain/useStreamlinedContactForm';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';

interface StreamlinedContactAdvancedProps {
  formHook: UseStreamlinedContactFormReturn;
}

// Helper components to reduce complexity
const ContactInfoSection: React.FC<{
  formData: any;
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
}> = ({ formData, updateFormField }) => (
  <>
    <div>
      <Label htmlFor="linkedinUrl">LinkedIn URL</Label>
      <Input
        id="linkedinUrl"
        value={formData.linkedinUrl}
        onChange={(e) => updateFormField('linkedinUrl', e.target.value)}
        placeholder="https://linkedin.com/in/johndoe"
      />
    </div>

    <div>
      <Label htmlFor="notes">Notes</Label>
      <Textarea
        id="notes"
        value={formData.notes}
        onChange={(e) => updateFormField('notes', e.target.value)}
        placeholder="Additional notes about this contact..."
        rows={3}
      />
    </div>
  </>
);

const ProcessingOptionsSection: React.FC<{
  workflowOptions: any;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;
}> = ({ workflowOptions, updateWorkflowOption }) => (
  <div className="space-y-3">
    <Label className="text-sm font-medium">Processing Options</Label>

    {/* Simplified to only show duplicate detection toggle */}
    <div className="flex items-center justify-between">
      <div className="flex flex-col">
        <span className="text-sm">Skip duplicate check</span>
        <span className="text-xs text-gray-500">
          Create contact without checking for duplicates
        </span>
      </div>
      <Switch
        checked={workflowOptions.skipDuplicateCheck || false}
        onCheckedChange={(checked) =>
          updateWorkflowOption('skipDuplicateCheck', checked)
        }
      />
    </div>
  </div>
);

const ThresholdsSection: React.FC<{
  workflowOptions: any;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;
}> = ({ workflowOptions, updateWorkflowOption: _updateWorkflowOption }) => {
  // Only show in DEV mode
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium">Duplicate Detection (DEV)</Label>

      <div className="space-y-2">
        <div className="text-xs text-gray-600 p-3 bg-gray-50 rounded border">
          <div className="font-medium mb-2">Debug Information:</div>
          <div className="space-y-1">
            <div>Form Data: {JSON.stringify(workflowOptions, null, 2)}</div>
            <div>Auto-merge: Disabled in DEV mode</div>
            <div>Thresholds: Managed in deduplication.config.ts</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const StreamlinedContactAdvanced: React.FC<
  StreamlinedContactAdvancedProps
> = ({ formHook }) => {
  const { formData, workflowOptions, updateFormField, updateWorkflowOption } =
    formHook;

  return (
    <div className="space-y-4 pt-4 border-t">
      <ContactInfoSection
        formData={formData}
        updateFormField={updateFormField}
      />

      <ProcessingOptionsSection
        workflowOptions={workflowOptions}
        updateWorkflowOption={updateWorkflowOption}
      />

      <ThresholdsSection
        workflowOptions={workflowOptions}
        updateWorkflowOption={updateWorkflowOption}
      />
    </div>
  );
};

export default StreamlinedContactAdvanced;

import React from 'react';
import { 
  Input,
  Label,
  Textarea,
  Switch,
} from '../ui';
import type { UseStreamlinedContactFormReturn } from '../../hooks/useStreamlinedContactForm';
import type { StreamlinedContactData, WorkflowOptions } from './StreamlinedContactModal';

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
  updateWorkflowOption: <K extends keyof WorkflowOptions>(key: K, value: WorkflowOptions[K]) => void;
}> = ({ workflowOptions, updateWorkflowOption }) => (
  <div className="space-y-3">
    <Label className="text-sm font-medium">Processing Options</Label>
    
    {[
      {
        key: 'skipDuplicateCheck',
        title: 'Skip duplicate check',
        description: 'Create contact without checking for duplicates'
      },
      {
        key: 'skipCompanyExtraction',
        title: 'Skip company extraction',
        description: "Don't automatically create or link companies"
      },
      {
        key: 'createMissingCompanies',
        title: 'Create missing companies',
        description: "Automatically create companies that don't exist"
      },
      {
        key: 'backgroundMode',
        title: 'Background processing',
        description: 'Process automatically with minimal user interaction'
      },
      {
        key: 'showConfirmation',
        title: 'Show confirmations',
        description: 'Display confirmation dialogs for important actions'
      }
    ].map(option => (
      <div key={option.key} className="flex items-center justify-between">
        <div className="flex flex-col">
          <span className="text-sm">{option.title}</span>
          <span className="text-xs text-gray-500">{option.description}</span>
        </div>
        <Switch 
          checked={workflowOptions[option.key]}
          onCheckedChange={(checked) => updateWorkflowOption(option.key as keyof WorkflowOptions, checked)}
        />
      </div>
    ))}
  </div>
);

const ThresholdsSection: React.FC<{
  workflowOptions: any;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(key: K, value: WorkflowOptions[K]) => void;
}> = ({ workflowOptions, updateWorkflowOption }) => (
  <div className="space-y-3">
    <Label className="text-sm font-medium">Duplicate Detection</Label>
    
    <div className="space-y-2">
      <div>
        <Label className="text-xs text-gray-600">
          Duplicate threshold: {workflowOptions.duplicateThreshold}%
        </Label>
        <input
          type="range"
          min="50"
          max="100"
          value={workflowOptions.duplicateThreshold}
          onChange={(e) => updateWorkflowOption('duplicateThreshold', parseInt(e.target.value, 10))}
          className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
        />
        <div className="flex justify-between text-xs text-gray-500">
          <span>Less strict</span>
          <span>More strict</span>
        </div>
      </div>
      
      <div>
        <Label className="text-xs text-gray-600">
          Auto-merge threshold: {workflowOptions.autoMergeThreshold}%
        </Label>
        <input
          type="range"
          min="80"
          max="100"
          value={workflowOptions.autoMergeThreshold}
          onChange={(e) => updateWorkflowOption('autoMergeThreshold', parseInt(e.target.value, 10))}
          className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
        />
        <div className="flex justify-between text-xs text-gray-500">
          <span>Manual review</span>
          <span>Auto-merge</span>
        </div>
      </div>
    </div>
  </div>
);

export const StreamlinedContactAdvanced: React.FC<StreamlinedContactAdvancedProps> = ({ formHook }) => {
  const { formData, workflowOptions, updateFormField, updateWorkflowOption } = formHook;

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
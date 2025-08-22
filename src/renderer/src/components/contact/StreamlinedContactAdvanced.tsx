import React from 'react';
import { 
  Input,
  Label,
  Textarea,
  Switch,
} from '../ui';
import type { UseStreamlinedContactFormReturn } from '../../hooks/useStreamlinedContactForm';

interface StreamlinedContactAdvancedProps {
  formHook: UseStreamlinedContactFormReturn;
}

export const StreamlinedContactAdvanced: React.FC<StreamlinedContactAdvancedProps> = ({
  formHook
}) => {
  const {
    formData,
    workflowOptions,
    updateFormField,
    updateWorkflowOption,
  } = formHook;

  return (
    <div className="space-y-4 pt-4 border-t">
      {/* Additional Contact Information */}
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

      {/* Workflow Processing Options */}
      <div className="space-y-3">
        <Label className="text-sm font-medium">Processing Options</Label>
        
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-sm">Skip duplicate check</span>
            <span className="text-xs text-gray-500">
              Create contact without checking for duplicates
            </span>
          </div>
          <Switch 
            checked={workflowOptions.skipDuplicateCheck}
            onCheckedChange={(checked) => updateWorkflowOption('skipDuplicateCheck', checked)}
          />
        </div>
        
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-sm">Skip company extraction</span>
            <span className="text-xs text-gray-500">
              Don't automatically create or link companies
            </span>
          </div>
          <Switch 
            checked={workflowOptions.skipCompanyExtraction}
            onCheckedChange={(checked) => updateWorkflowOption('skipCompanyExtraction', checked)}
          />
        </div>
        
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-sm">Create missing companies</span>
            <span className="text-xs text-gray-500">
              Automatically create companies that don't exist
            </span>
          </div>
          <Switch 
            checked={workflowOptions.createMissingCompanies}
            onCheckedChange={(checked) => updateWorkflowOption('createMissingCompanies', checked)}
          />
        </div>

        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-sm">Background processing</span>
            <span className="text-xs text-gray-500">
              Process automatically with minimal user interaction
            </span>
          </div>
          <Switch 
            checked={workflowOptions.backgroundMode}
            onCheckedChange={(checked) => updateWorkflowOption('backgroundMode', checked)}
          />
        </div>
        
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-sm">Show confirmations</span>
            <span className="text-xs text-gray-500">
              Display confirmation dialogs for important actions
            </span>
          </div>
          <Switch 
            checked={workflowOptions.showConfirmation}
            onCheckedChange={(checked) => updateWorkflowOption('showConfirmation', checked)}
          />
        </div>
      </div>

      {/* Duplicate Detection Thresholds */}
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
              onChange={(e) => updateWorkflowOption('duplicateThreshold', parseInt(e.target.value))}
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
              onChange={(e) => updateWorkflowOption('autoMergeThreshold', parseInt(e.target.value))}
              className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
            />
            <div className="flex justify-between text-xs text-gray-500">
              <span>Manual review</span>
              <span>Auto-merge</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StreamlinedContactAdvanced;
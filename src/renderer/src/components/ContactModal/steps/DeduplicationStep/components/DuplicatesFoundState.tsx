/**
 * DuplicatesFoundState Component
 * Container for when duplicates are found - includes list, actions, settings, and merge UI
 */
import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Users, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardHeader, CardContent, Badge } from '../../../../ui';
import { ContactData, DuplicateCheckResult, MergeSelections } from '../types';
import { DuplicatesList } from './DuplicatesList';
import { AdvancedSettings } from './AdvancedSettings';
import { MergeFieldSelector } from './MergeFieldSelector';

interface DuplicatesFoundStateProps {
  result: DuplicateCheckResult;
  contactData: ContactData;
  showMergeDetails: boolean;
  showAdvancedSettings: boolean;
  showPromptEditor: boolean;
  customPrompt: string;
  isLoadingPrompt: boolean;
  mergeSelections: MergeSelections;
  getConfidenceColor: (confidence: number) => string;
  getConfidenceLabel: (confidence: number) => string;
  onAction: (action: 'merge' | 'create_new') => void;
  onMergeComplete: () => void;
  onMergeSelectionChange: (
    field: keyof MergeSelections,
    value: 'existing' | 'new'
  ) => void;
  onCancelMerge: () => void;
  onToggleAdvancedSettings: () => void;
  onTogglePromptEditor: () => void;
  onCustomPromptChange: (prompt: string) => void;
  onUpdatePrompt: () => Promise<void>;
  onLoadCurrentPrompt: () => Promise<void>;
}

export const DuplicatesFoundState: React.FC<DuplicatesFoundStateProps> = ({
  result,
  contactData,
  showMergeDetails,
  showAdvancedSettings,
  showPromptEditor,
  customPrompt,
  isLoadingPrompt,
  mergeSelections,
  getConfidenceColor,
  getConfidenceLabel,
  onAction,
  onMergeComplete,
  onMergeSelectionChange,
  onCancelMerge,
  onToggleAdvancedSettings,
  onTogglePromptEditor,
  onCustomPromptChange,
  onUpdatePrompt,
  onLoadCurrentPrompt,
}) => {
  const { t } = useTranslation();

  return (
    <motion.div
      key="duplicates-found"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
    >
      <Card className="border-amber-200 bg-amber-50">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-6 h-6 text-amber-600" />
              <div>
                <h3 className="text-lg font-semibold text-amber-800">
                  {t('contacts.potentialDuplicatesFound')}
                </h3>
                <div className="mt-3">
                  <Badge
                    className={`${getConfidenceColor(result.confidence)} px-3 py-2 border text-sm font-medium`}
                  >
                    {result.confidence}%{' '}
                    {getConfidenceLabel(result.confidence)} Confidence
                  </Badge>
                </div>
              </div>
            </div>

            {/* Advanced Settings Toggle */}
            <div className="flex items-center space-x-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleAdvancedSettings}
              >
                <Settings className="w-4 h-4 mr-1" />
                {t('contacts.advanced')}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Duplicates List */}
          <DuplicatesList
            duplicates={result.possibleDuplicates}
            overallConfidence={result.confidence}
            getConfidenceColor={getConfidenceColor}
          />

          {/* Advanced Settings */}
          {showAdvancedSettings && (
            <AdvancedSettings
              result={result}
              showPromptEditor={showPromptEditor}
              customPrompt={customPrompt}
              isLoadingPrompt={isLoadingPrompt}
              onTogglePromptEditor={onTogglePromptEditor}
              onCustomPromptChange={onCustomPromptChange}
              onUpdatePrompt={onUpdatePrompt}
              onLoadCurrentPrompt={onLoadCurrentPrompt}
            />
          )}

          {/* Action buttons */}
          {!showMergeDetails && (
            <div className="flex space-x-3 pt-4">
              <Button onClick={() => onAction('merge')} className="flex-1">
                <Users className="w-4 h-4 mr-2" />
                {t('contacts.mergeContacts')}
              </Button>
              <Button
                variant="outline"
                onClick={() => onAction('create_new')}
                className="flex-1"
              >
                {t('contacts.createAsNewContact')}
              </Button>
            </div>
          )}

          {/* Merge details view */}
          {showMergeDetails && result.possibleDuplicates[0] && (
            <MergeFieldSelector
              contactData={contactData}
              existingContact={result.possibleDuplicates[0]}
              mergeSelections={mergeSelections}
              onSelectionChange={onMergeSelectionChange}
              onConfirm={onMergeComplete}
              onCancel={onCancelMerge}
            />
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};

/**
 * AdvancedSettings Component
 * Displays AI analysis details and prompt editor
 */
import React from 'react';
import { motion } from 'framer-motion';
import { Loader2, Edit3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Badge, Label, Textarea } from '../../../../ui';
import { DuplicateCheckResult } from '../types';

interface AdvancedSettingsProps {
  result: DuplicateCheckResult;
  showPromptEditor: boolean;
  customPrompt: string;
  isLoadingPrompt: boolean;
  onTogglePromptEditor: () => void;
  onCustomPromptChange: (prompt: string) => void;
  onUpdatePrompt: () => Promise<void>;
  onLoadCurrentPrompt: () => Promise<void>;
}

export const AdvancedSettings: React.FC<AdvancedSettingsProps> = ({
  result,
  showPromptEditor,
  customPrompt,
  isLoadingPrompt,
  onTogglePromptEditor,
  onCustomPromptChange,
  onUpdatePrompt,
  onLoadCurrentPrompt,
}) => {
  const { t } = useTranslation();

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="border-t pt-4"
      data-testid="advanced-settings"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-sm">
            {t('intelligence.analysisDetails')}
          </h4>
          <Badge variant="outline" className="text-xs">
            {t('contacts.aiPoweredDetection')}
          </Badge>
        </div>

        {result.reasoning && (
          <div className="bg-white rounded p-3 border">
            <Label className="text-xs font-medium text-gray-600">
              {t('contacts.aiReasoning')}
            </Label>
            <p className="text-sm mt-1">{result.reasoning}</p>
          </div>
        )}

        {result.analysisDetails && (
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white rounded p-2 border">
              <div className="text-xs text-gray-600">
                {t('contacts.emailMatches')}
              </div>
              <div className="font-medium">
                {result.analysisDetails.emailMatches}
              </div>
            </div>
            <div className="bg-white rounded p-2 border">
              <div className="text-xs text-gray-600">
                {t('contacts.nameMatches')}
              </div>
              <div className="font-medium">
                {result.analysisDetails.nameMatches}
              </div>
            </div>
            <div className="bg-white rounded p-2 border">
              <div className="text-xs text-gray-600">
                {t('contacts.phoneMatches')}
              </div>
              <div className="font-medium">
                {result.analysisDetails.phoneMatches}
              </div>
            </div>
            <div className="bg-white rounded p-2 border">
              <div className="text-xs text-gray-600">
                {t('contacts.overallScore')}
              </div>
              <div className="font-medium">
                {result.analysisDetails.overallScore}
              </div>
            </div>
          </div>
        )}

        {/* LLM Prompt Modification */}
        <div>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={onTogglePromptEditor}
          >
            <Edit3 className="w-4 h-4 mr-2" />
            {t('contacts.modifyDeduplicationPrompt')}
          </Button>

          {showPromptEditor && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3"
            >
              <div className="space-y-3">
                <Label className="text-sm">
                  {t('contacts.customizeAiAnalysis')}
                </Label>
                <Textarea
                  value={customPrompt}
                  onChange={(e) => onCustomPromptChange(e.target.value)}
                  placeholder={t('contacts.enterDeduplicationPrompt')}
                  className="min-h-[100px] text-sm"
                  disabled={isLoadingPrompt}
                />
                <div className="flex space-x-2">
                  <Button
                    size="sm"
                    onClick={onUpdatePrompt}
                    disabled={isLoadingPrompt || !customPrompt.trim()}
                  >
                    {isLoadingPrompt ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : null}
                    {t('contacts.updateAndReanalyze')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onLoadCurrentPrompt}
                    disabled={isLoadingPrompt}
                  >
                    {t('contacts.resetToDefault')}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  );
};

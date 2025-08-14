/**
 * Contact Enhancement Tab Component
 * Handles AI-powered contact enhancement and enrichment
 */

import React, { useState, useCallback } from 'react';
import { Sparkles, Loader, AlertCircle } from 'lucide-react';
import type { Contact, EnhancementResult } from '../../types/contacts';
import { enhanceContact } from '../../utils/contactEnhancement';
import EnhancedEnhancementSidebar from '../ContactEnhancement/EnhancedEnhancementSidebar';
import InlineEnhancementView from '../ContactEnhancement/InlineEnhancementView';
import { EnrichmentHistoryPanel } from '../ContactEnrichment/EnrichmentHistoryPanel';
import { LinkedInEnhancementService } from '../../services/LinkedInEnhancementService';
import { logger } from '../../utils/logger';

interface ContactEnhancementTabProps {
  contact: Contact;
  onContactUpdate: () => Promise<void>;
}

export const ContactEnhancementTab: React.FC<ContactEnhancementTabProps> = ({
  contact,
  onContactUpdate,
}) => {
  const [isEnhancing, setIsEnhancing] = useState<boolean>(false);
  const [enhancementResult, setEnhancementResult] =
    useState<EnhancementResult | null>(null);
  const [enhancementError, setEnhancementError] = useState<string | null>(null);
  const [enhancementView, setEnhancementView] = useState<
    'sidebar' | 'inline' | 'history'
  >('sidebar');

  const handleEnhanceContact = useCallback(async () => {
    if (!contact) return;

    setIsEnhancing(true);
    setEnhancementError(null);
    setEnhancementResult(null);

    try {
      logger.info('Starting contact enhancement for:', {
        contactId: contact.id,
      });

      // Use the LinkedIn enhancement service for public profile enrichment
      const result = await LinkedInEnhancementService.enhanceContact(
        contact as any
      );
      const mapped: EnhancementResult = {
        field: 'job_title',
        oldValue: (contact as any).job_title || null,
        newValue: (result as any).headline || (result as any).position || null,
        confidence: 0.8,
      };
      setEnhancementResult(mapped);
      logger.info('Enhancement completed successfully');
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Enhancement failed';
      setEnhancementError(errorMessage);
      logger.error('Enhancement error:', { error });
    } finally {
      setIsEnhancing(false);
    }
  }, [contact]);

  const handleApplyEnhancements = async (selectedEnhancements: any) => {
    try {
      // Apply the selected enhancements to the contact
      const updateResult = await window.api.invoke(
        'contact:update',
        contact.id,
        selectedEnhancements
      );

      if (updateResult?.success) {
        await onContactUpdate();
        setEnhancementResult(null); // Clear the enhancement result after applying
      } else {
        throw new Error(updateResult?.error || 'Failed to apply enhancements');
      }
    } catch (error) {
      logger.error('Error applying enhancements:', { error });
      setEnhancementError(
        error instanceof Error ? error.message : 'Failed to apply enhancements'
      );
    }
  };

  const handleCancelEnhancement = () => {
    setEnhancementResult(null);
    setEnhancementError(null);
  };

  return (
    <div className="enhancement-tab">
      <div className="enhancement-header mb-6">
        <h3 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-4">
          AI Enhancement
        </h3>

        <div className="flex items-center justify-between">
          <div className="flex space-x-2">
            <button
              onClick={() => setEnhancementView('sidebar')}
              className={`px-3 py-1 text-sm rounded ${
                enhancementView === 'sidebar'
                  ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]'
                  : 'text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]'
              }`}
            >
              Sidebar View
            </button>
            <button
              onClick={() => setEnhancementView('inline')}
              className={`px-3 py-1 text-sm rounded ${
                enhancementView === 'inline'
                  ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]'
                  : 'text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]'
              }`}
            >
              Inline View
            </button>
            <button
              onClick={() => setEnhancementView('history')}
              className={`px-3 py-1 text-sm rounded ${
                enhancementView === 'history'
                  ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]'
                  : 'text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]'
              }`}
            >
              History
            </button>
          </div>

          <button
            onClick={handleEnhanceContact}
            disabled={isEnhancing}
            className="flex items-center space-x-2 bg-[var(--color-brand-600)] hover:bg-[var(--color-brand-700)] disabled:bg-[var(--color-brand-400)] text-white px-4 py-2 rounded-lg transition-colors"
          >
            {isEnhancing ? (
              <Loader className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{isEnhancing ? 'Enhancing...' : 'Enhance Contact'}</span>
          </button>
        </div>
      </div>

      {/* Error Display */}
      {enhancementError && (
        <div className="mb-4 p-4 bg-[var(--color-error-50)] dark:bg-[var(--color-error-900)]/20 border border-[var(--color-error-200)] dark:border-[var(--color-error-800)] rounded-lg">
          <div className="flex items-center space-x-2">
            <AlertCircle className="h-4 w-4 text-[var(--color-error-600)] dark:text-[var(--color-error-400)]" />
            <span className="text-[var(--color-error-800)] dark:text-[var(--color-error-200)]">
              Enhancement Error: {enhancementError}
            </span>
          </div>
        </div>
      )}

      {/* Enhancement Views */}
      <div className="enhancement-content">
        {enhancementView === 'sidebar' && enhancementResult && (
          <EnhancedEnhancementSidebar
            open={true}
            onClose={handleCancelEnhancement}
            contact={contact as any}
            enhancementResults={[enhancementResult as any]}
            onAccept={async (merged) => handleApplyEnhancements(merged)}
            onReject={handleCancelEnhancement}
          />
        )}

        {enhancementView === 'inline' && enhancementResult && (
          <InlineEnhancementView
            contact={contact as any}
            onApplyChanges={handleApplyEnhancements}
            onCancel={handleCancelEnhancement}
          />
        )}

        {enhancementView === 'history' && (
          <EnrichmentHistoryPanel contactId={contact.id} />
        )}

        {!enhancementResult && !isEnhancing && (
          <div className="text-center py-12">
            <Sparkles className="h-12 w-12 text-[var(--color-gray-400)] dark:text-[var(--color-gray-600)] mx-auto mb-4" />
            <h4 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-2">
              Enhance this contact with AI
            </h4>
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-6 max-w-md mx-auto">
              Use AI to automatically find and add missing information like job
              titles, company details, social profiles, and more.
            </p>
            <button
              onClick={handleEnhanceContact}
              className="bg-[var(--color-brand-600)] hover:bg-[var(--color-brand-700)] text-white px-6 py-3 rounded-lg transition-colors"
            >
              Start Enhancement
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ContactEnhancementTab;

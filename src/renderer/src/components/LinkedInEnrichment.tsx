import React, { useState, useCallback } from 'react';
import { Building2, X, Loader2 } from 'lucide-react';
import { UnifiedContactFormData } from '../types/UnifiedContactModal';
import { 
  validateLinkedInUrl as validateLinkedInURL,
  enrichFromLinkedIn,
  getLinkedInFieldSuggestions
} from '../utils/linkedinEnrichment';
import { logger } from '../utils/logger';

interface LinkedInEnrichmentProps {
  linkedinUrl: string;
  currentFormData: UnifiedContactFormData;
  onFieldUpdate: (field: keyof UnifiedContactFormData, value: any) => void;
  className?: string;
}

interface LinkedInSuggestion {
  field: string;
  currentValue: string;
  suggestedValue: string;
  confidence: number;
}

export const LinkedInEnrichment: React.FC<LinkedInEnrichmentProps> = ({
  linkedinUrl,
  currentFormData,
  onFieldUpdate,
  className = ''
}) => {
  const [isEnriching, setIsEnriching] = useState(false);
  const [suggestions, setSuggestions] = useState<LinkedInSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const handleEnrichment = useCallback(async (url: string) => {
    if (!url.trim()) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    const validation = validateLinkedInURL(url);
    if (!validation.isValid) {
      logger.warn('Invalid LinkedIn URL for enrichment', { url, error: validation.error });
      return;
    }

    setIsEnriching(true);
    setShowSuggestions(false);

    try {
      logger.info('Starting LinkedIn enrichment', { url: validation.cleanUrl });
      
      const result = await enrichFromLinkedIn(validation.cleanUrl!);
      
      if (result.success && result.profile) {
        const fieldSuggestions = getLinkedInFieldSuggestions(result.profile, currentFormData);
        
        if (fieldSuggestions.length > 0) {
          setSuggestions(fieldSuggestions);
          setShowSuggestions(true);
          
          logger.info('LinkedIn enrichment suggestions generated', {
            suggestionsCount: fieldSuggestions.length,
            suggestions: fieldSuggestions.map(s => ({ field: s.field, confidence: s.confidence }))
          });
        } else {
          logger.info('No LinkedIn enrichment suggestions (data already matches)', { 
            profile: result.profile 
          });
        }
      } else {
        logger.warn('LinkedIn enrichment failed or returned no data', { 
          success: result.success, 
          error: result.error 
        });
      }
    } catch (error) {
      logger.error('LinkedIn enrichment error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        url
      });
    } finally {
      setIsEnriching(false);
    }
  }, [currentFormData]);

  const applySuggestion = useCallback((field: string, value: string) => {
    onFieldUpdate(field as keyof UnifiedContactFormData, value);
    
    // Remove applied suggestion from list
    setSuggestions(prev => prev.filter(s => s.field !== field));
    
    // Hide suggestions if none left
    setSuggestions(prev => {
      if (prev.length <= 1) {
        setShowSuggestions(false);
      }
      return prev.filter(s => s.field !== field);
    });
  }, [onFieldUpdate]);

  const dismissSuggestions = useCallback(() => {
    setSuggestions([]);
    setShowSuggestions(false);
  }, []);

  return (
    <div className={className}>
      {/* LinkedIn URL Input */}
      <div className="relative">
        <input
          value={linkedinUrl}
          onChange={(e) => onFieldUpdate('linkedinUrl', e.target.value)}
          onBlur={(e) => handleEnrichment(e.target.value)}
          className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500 pr-10"
          placeholder="https://linkedin.com/in/username"
        />
        {isEnriching && (
          <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
          </div>
        )}
      </div>

      {/* LinkedIn Enrichment Suggestions */}
      {showSuggestions && suggestions.length > 0 && (
        <div className="mt-4 p-4 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h4 className="text-sm font-medium text-blue-800 dark:text-blue-200">
                LinkedIn Profile Data Found
              </h4>
            </div>
            <button
              onClick={dismissSuggestions}
              className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          
          <div className="space-y-2">
            {suggestions.map((suggestion, index) => (
              <div key={`${suggestion.field}-${index}`} className="flex items-center justify-between p-2 bg-white/50 dark:bg-zinc-800/30 rounded border">
                <div className="flex-1">
                  <div className="text-xs text-blue-600 dark:text-blue-400 font-medium uppercase tracking-wide">
                    {suggestion.field}
                  </div>
                  <div className="text-sm text-zinc-800 dark:text-zinc-200 mt-1">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {suggestion.currentValue || 'Not set'}
                    </span>
                    <span className="mx-2 text-zinc-400">→</span>
                    <span className="font-medium">{suggestion.suggestedValue}</span>
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    {suggestion.confidence}% confidence
                  </div>
                </div>
                <button
                  onClick={() => applySuggestion(suggestion.field, suggestion.suggestedValue)}
                  className="ml-3 px-3 py-1 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded transition"
                >
                  Apply
                </button>
              </div>
            ))}
          </div>
          
          <div className="mt-3 text-xs text-blue-600 dark:text-blue-400">
            💡 Data fetched from LinkedIn profile
          </div>
        </div>
      )}
    </div>
  );
};
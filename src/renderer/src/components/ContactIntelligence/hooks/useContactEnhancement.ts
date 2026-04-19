// SPDX-License-Identifier: EUPL-1.2
import type { Dispatch, SetStateAction } from 'react';
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../../utils/logger';
import { entityDirectClient, analyticsClient } from '../../../ipc/clients';
import type {
  UseContactEnhancementReturn,
  PublicProfileData,
  EnhancementState,
} from '../types/contactIntelligenceTypes';
import {
  sanitizeContactName,
  sanitizeContactForLog,
} from '../../../../../utils/piiSanitizer';

type AddDebug = (message: string) => void;
type TrackEvent = (eventName: string, data: any) => void;
type SetEnhancement = Dispatch<SetStateAction<EnhancementState>>;

/**
 * Track an analytics event without letting failures escape.
 */
function trackAnalyticsSafely(eventName: string, data: any): void {
  try {
    analyticsClient.track({ event: eventName, properties: data });
  } catch (error) {
    logger.warn('Analytics tracking failed:', { error });
  }
}

/**
 * Emit debug breadcrumbs that describe the contact payload sent for enhancement.
 */
function logContactContext(
  contactData: any,
  sanitizedContactName: string,
  addDebugInfo: AddDebug
): void {
  const sanitizedContact = sanitizeContactForLog(contactData);
  addDebugInfo(`Starting enhancement for "${sanitizedContactName}"`);
  addDebugInfo(`Contact data: ${JSON.stringify(sanitizedContact, null, 2)}`);

  if (contactData.company) {
    addDebugInfo(`Company: provided`);
  }
  if (contactData.email) {
    addDebugInfo(
      `Email: ${sanitizedContact?.emailDomain ? `@${sanitizedContact.emailDomain}` : 'provided'}`
    );
  }
}

interface ApplyEnhancementResultOptions {
  contactData: any;
  sanitizedContactName: string;
  setEnhancement: SetEnhancement;
  addDebugInfo: AddDebug;
  trackEvent: TrackEvent;
}

/**
 * Apply a successful enhancement result: log details, update state, track event.
 */
function applyEnhancementSuccess(
  profileData: PublicProfileData,
  opts: ApplyEnhancementResultOptions
): void {
  const {
    contactData,
    sanitizedContactName,
    setEnhancement,
    addDebugInfo,
    trackEvent,
  } = opts;
  addDebugInfo('✓ Enhancement completed successfully');

  if (profileData.linkedin) {
    addDebugInfo('✓ LinkedIn profile found');
  }
  if (profileData.wikipedia) {
    addDebugInfo('✓ Wikipedia information found');
  }

  addDebugInfo(`Confidence: ${Math.round(profileData.confidence * 100)}%`);
  addDebugInfo(`Sources: ${profileData.sources.join(', ')}`);

  setEnhancement((prev) => ({
    ...prev,
    loading: false,
    profileData,
    error: null,
  }));

  trackEvent('contact_enhancement_completed', {
    contact_id: contactData.id,
    contact_name: sanitizedContactName,
    confidence: profileData.confidence,
    sources: profileData.sources,
    has_linkedin: !!profileData.linkedin,
    has_wikipedia: !!profileData.wikipedia,
    enhancement_time: Date.now(),
  });
}

/**
 * Apply a failed enhancement result (handler returned `success: false`).
 */
function applyEnhancementFailure(
  errorMessage: string,
  opts: ApplyEnhancementResultOptions
): void {
  const {
    contactData,
    sanitizedContactName,
    setEnhancement,
    addDebugInfo,
    trackEvent,
  } = opts;
  addDebugInfo(`✗ Enhancement failed: ${errorMessage}`);
  setEnhancement((prev) => ({ ...prev, loading: false, error: errorMessage }));
  trackEvent('contact_enhancement_failed', {
    contact_id: contactData.id,
    contact_name: sanitizedContactName,
    error: errorMessage,
    source: 'contact_intelligence_panel',
  });
}

/**
 * Apply a thrown enhancement error: log it, update state, and track the event.
 */
function applyEnhancementError(
  error: unknown,
  contactData: any,
  setEnhancement: SetEnhancement,
  addDebugInfo: AddDebug,
  trackEvent: TrackEvent
): string {
  const errorMessage =
    error instanceof Error ? error.message : 'Unknown enhancement error';
  addDebugInfo(`✗ Enhancement error: ${errorMessage}`);

  setEnhancement((prev) => ({ ...prev, loading: false, error: errorMessage }));

  trackEvent('contact_enhancement_error', {
    contact_id: contactData.id,
    contact_name: sanitizeContactName(
      contactData.first_name,
      contactData.last_name
    ),
    error: errorMessage,
    source: 'contact_intelligence_panel',
  });

  return errorMessage;
}

/**
 * Fetch contact entity by id and update state. Throws on failure.
 */
async function fetchContactById(
  contactId: string,
  setContact: Dispatch<SetStateAction<any>>,
  setEnhancement: SetEnhancement
): Promise<any> {
  try {
    const result = await entityDirectClient.get({ id: contactId });
    if (result.success) {
      setContact(result.data);
      return result.data;
    }
    throw new Error(result.error || 'Failed to load contact');
  } catch (error) {
    logger.error('Failed to load contact:', { error });
    setEnhancement((prev) => ({
      ...prev,
      error: error instanceof Error ? error.message : 'Failed to load contact',
    }));
    throw error;
  }
}

interface RunEnhancementDeps {
  contactData: any;
  setEnhancement: SetEnhancement;
  addDebugInfo: AddDebug;
  trackEvent: TrackEvent;
}

/**
 * Execute the enhancement IPC call and dispatch result to success/failure helpers.
 */
async function runEnhancement(deps: RunEnhancementDeps): Promise<void> {
  const { contactData, setEnhancement, addDebugInfo, trackEvent } = deps;
  const sanitizedContactName = sanitizeContactName(
    contactData.first_name,
    contactData.last_name
  );

  trackEvent('contact_enhancement_started', {
    contact_id: contactData.id,
    contact_name: sanitizedContactName,
    has_linkedin: !!contactData.linkedin,
    has_company: !!contactData.company,
    source: 'contact_intelligence_panel',
  });

  setEnhancement((prev) => ({
    ...prev,
    loading: true,
    error: null,
    debugInfo: [],
  }));

  try {
    logContactContext(contactData, sanitizedContactName, addDebugInfo);
    addDebugInfo('Calling publicLinkedIn.enhanceContact...');
    const result =
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.publicLinkedIn?.enhanceContact(contactData);

    const resultOpts: ApplyEnhancementResultOptions = {
      contactData,
      sanitizedContactName,
      setEnhancement,
      addDebugInfo,
      trackEvent,
    };
    if (result.success) {
      applyEnhancementSuccess(result.data as PublicProfileData, resultOpts);
    } else {
      applyEnhancementFailure(result.error || 'Enhancement failed', resultOpts);
    }
  } catch (error) {
    applyEnhancementError(
      error,
      contactData,
      setEnhancement,
      addDebugInfo,
      trackEvent
    );
    throw error;
  }
}

/**
 * Build the enhancement summary object consumed by the UI.
 */
function buildEnhancementSummary(
  enhancement: EnhancementState,
  t: (key: string, opts?: any) => string
): { status: string; message: string; data?: Record<string, unknown> } {
  const { profileData, loading, error } = enhancement;

  if (loading) {
    return {
      status: 'loading',
      message: t('contactIntelligence.enhancement.enhancing'),
    };
  }
  if (error) {
    return { status: 'error', message: error };
  }
  if (!profileData) {
    return {
      status: 'idle',
      message: t('contactIntelligence.enhancement.noData'),
    };
  }

  const sources = profileData.sources.length;
  const confidence = Math.round(profileData.confidence * 100);

  return {
    status: 'success',
    message: t('contactIntelligence.enhancement.successSummary', {
      sources,
      confidence,
    }),
    data: {
      hasLinkedIn: !!profileData.linkedin,
      hasWikipedia: !!profileData.wikipedia,
      confidence: profileData.confidence,
      sources: profileData.sources,
    },
  };
}

/**
 * Custom hook for contact enhancement functionality
 * Handles LinkedIn/Wikipedia profile enhancement with debug tracking
 */
export const useContactEnhancement = (): UseContactEnhancementReturn => {
  const { t } = useTranslation();
  const [contact, setContact] = useState<any>(null);
  const [enhancement, setEnhancement] = useState<EnhancementState>({
    loading: false,
    error: null,
    debugInfo: [],
    profileData: null,
  });

  const safeTrackEvent = useCallback<TrackEvent>(trackAnalyticsSafely, []);

  /**
   * Add debug information with timestamp
   */
  const addDebugInfo = useCallback<AddDebug>((message) => {
    const timestamp = new Date().toLocaleTimeString();
    setEnhancement((prev) => ({
      ...prev,
      debugInfo: [...(prev.debugInfo || []), `${timestamp}: ${message}`],
    }));
  }, []);

  const loadContact = useCallback(
    (contactId: string) =>
      fetchContactById(contactId, setContact, setEnhancement),
    []
  );

  const enhance = useCallback(
    async (contactId: string) => {
      let contactData = contact;
      if (!contactData || contactData.id !== contactId) {
        contactData = await loadContact(contactId);
      }
      if (!contactData) {
        throw new Error('No contact data available for enhancement');
      }
      await runEnhancement({
        contactData,
        setEnhancement,
        addDebugInfo,
        trackEvent: safeTrackEvent,
      });
    },
    [contact, loadContact, safeTrackEvent, addDebugInfo]
  );

  const reset = useCallback(() => {
    setContact(null);
    setEnhancement({
      loading: false,
      error: null,
      debugInfo: [],
      profileData: null,
    });
  }, []);

  const getEnhancementSummary = useCallback(
    () => buildEnhancementSummary(enhancement, t),
    [enhancement, t]
  );

  /**
   * Get debug information as formatted string
   */
  const getDebugLog = useCallback(() => {
    return enhancement.debugInfo.join('\n');
  }, [enhancement.debugInfo]);

  return {
    contact,
    enhancement,
    enhance,
    reset,
    // Additional utility methods
    getEnhancementSummary,
    getDebugLog,
    loadContact,
  };
};

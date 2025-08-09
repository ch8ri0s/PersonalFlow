import { Services } from '../../types/serviceManager';
import { Contact } from '../../types';
import { logger } from '../../utils/logger';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';

type AnyRecord = Record<string, any>;

function buildUnifiedForDedup(data: AnyRecord) {
  const emailsArray: any[] = Array.isArray(data.emails) ? data.emails : [];
  const phonesArray: any[] = Array.isArray(data.phones) ? data.phones : [];
  return {
    firstName: (data.first_name || data.firstName || '').toString(),
    lastName: (data.last_name || data.lastName || '').toString(),
    emails: emailsArray
      .map((e) => (typeof e === 'string' ? e : e?.value))
      .filter(Boolean),
    phones: phonesArray
      .map((p) => (typeof p === 'string' ? p : p?.value))
      .filter(Boolean),
    company: (data.company || '').toString(),
  };
}

function findPrimaryEmail(data: AnyRecord): string | undefined {
  const emailsArray: any[] = Array.isArray(data.emails) ? data.emails : [];
  return (
    emailsArray.find((e) => e?.isPrimary)?.value ||
    emailsArray[0]?.value ||
    data.email ||
    undefined
  );
}

export class ContactCreateOrchestrator {
  /**
   * Pre-create orchestration: enforce LLM dedup and enrich payload with company from domain.
   * Throws to block creation if a duplicate above threshold is detected.
   */
  static async runPreCreate(input: AnyRecord, services: Services, monitoringService?: ContactCreationMonitoringService): Promise<AnyRecord> {
    const data: AnyRecord = { ...(input || {}) };

    // Start overall monitoring
    const orchestrationId = monitoringService 
      ? await monitoringService.startOperation('contact_creation', {
          feature: 'contact-creation-orchestration',
          userId: data.userId || 'system'
        })
      : null;

    // 1) Deduplication (server-side enforcement)
    const dedupService: any = (services as any).contactDeduplicationService;
    if (dedupService && typeof dedupService.checkForDuplicates === 'function') {
      const unified = buildUnifiedForDedup(data);
      const dedupResult = await dedupService.checkForDuplicates(unified);
      const cfg = typeof dedupService.getConfig === 'function' ? dedupService.getConfig() : { confidenceThreshold: 85 };
      const blockThreshold: number = typeof cfg.confidenceThreshold === 'number' ? cfg.confidenceThreshold : 85;
      if (dedupResult?.hasDuplicates && (dedupResult.confidence || 0) >= blockThreshold) {
        if (orchestrationId && monitoringService) {
          await monitoringService.completeOperation(orchestrationId, false, undefined, `Duplicate detected with confidence ${Math.round(dedupResult.confidence || 0)}%`);
        }
        throw new Error(`Duplicate detected with confidence ${Math.round(dedupResult.confidence || 0)}%`);
      }
    }

    // 2) Company extraction
    // 2a) Prefer LLM-based decision (existing vs new)
    const companyLLM: any = (services as any).companyLLMExtractionService;
    let llmHandled = false;
    if (companyLLM && typeof companyLLM.extractOrCreateFromInput === 'function') {
      try {
        const llmRes = await companyLLM.extractOrCreateFromInput({
          email: findPrimaryEmail(data),
          company: data.company,
        });
        if (llmRes?.success && llmRes.data) {
          data.company_id = llmRes.data.id;
          if (!data.company && llmRes.data.name) data.company = llmRes.data.name;
          llmHandled = true;
        }
      } catch (e) {
        // non-fatal, will try legacy
      }
    }

    // 2b) Fallback to rule-based from email domain
    if (!llmHandled) {
      const primaryEmail = findPrimaryEmail(data);
      const companyExtractor: any = (services as any).companyExtractionService;
      if (companyExtractor && typeof companyExtractor.extractFromEmail === 'function' && primaryEmail) {
        try {
          const compRes = await companyExtractor.extractFromEmail(primaryEmail);
          if (compRes?.success && compRes.data) {
            if (compRes.data.id) {
              data.company_id = compRes.data.id;
            }
            if (!data.company && compRes.data.name) {
              data.company = compRes.data.name;
            }
          }
        } catch (err) {
          logger.debug('Company extraction failed (non-fatal):', { err: err instanceof Error ? err.message : String(err) });
        }
      }
    }

    // Complete orchestration monitoring
    if (orchestrationId && monitoringService) {
      await monitoringService.completeOperation(orchestrationId, true, data);
    }

    return data;
  }

  /**
   * Post-create orchestration: trigger public enrichment and best-effort update.
   * Non-blocking; errors are swallowed after logging.
   */
  static async runPostCreate(contact: Contact, services: Services, monitoringService?: ContactCreationMonitoringService): Promise<void> {
    // Start LinkedIn enrichment monitoring
    const enrichmentId = monitoringService 
      ? await monitoringService.startOperation('linkedin_enrichment', {
          feature: 'post-create-linkedin-enrichment',
          contactId: contact.id,
          userId: 'system'
        })
      : null;
    const publicLinkedIn: any = (services as any).publicLinkedInScraperService;
    const contactService: any = (services as any).contactService;
    
    if (!publicLinkedIn || typeof publicLinkedIn.enhanceContact !== 'function') {
      if (enrichmentId && monitoringService) {
        await monitoringService.completeOperation(enrichmentId, false, undefined, 'LinkedIn service not available');
      }
      return;
    }
    
    try {
      const enrich = await publicLinkedIn.enhanceContact({
        name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
        email: (contact as any).email || null,
        linkedinUrl: (contact as any).linkedin_url || (contact as any).linkedin || null,
      });
      if (enrich?.success && enrich.data && contactService && typeof contactService.update === 'function') {
        const updates: any = {};
        if (enrich.data.jobTitle && !(contact as any).job_title) updates.job_title = enrich.data.jobTitle;
        if (enrich.data.linkedinUrl && !(contact as any).linkedin_url) updates.linkedin_url = enrich.data.linkedinUrl;
        if (Object.keys(updates).length > 0) {
          try {
            await contactService.update(contact.id as any, updates);
          } catch (e) {
            logger.debug('Post-create update failed (non-fatal):', { e: e instanceof Error ? e.message : String(e) });
          }
        }
      }
      
      // Complete successful enrichment
      if (enrichmentId && monitoringService) {
        await monitoringService.completeOperation(enrichmentId, true, enrich);
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : String(e);
      logger.debug('Public enrichment failed (non-fatal):', { e: errorMessage });
      
      if (enrichmentId && monitoringService) {
        await monitoringService.completeOperation(enrichmentId, false, undefined, errorMessage);
      }
    }
  }
}

export default ContactCreateOrchestrator;



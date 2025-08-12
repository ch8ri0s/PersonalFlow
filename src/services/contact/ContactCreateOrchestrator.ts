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

function extractDomainFromEmail(email?: string): string | undefined {
  if (!email || typeof email !== 'string' || !email.includes('@'))
    return undefined;
  const host = email.split('@')[1]?.toLowerCase().trim();
  return host || undefined;
}

export class ContactCreateOrchestrator {
  /**
   * Pre-create orchestration: enforce LLM dedup and enrich payload with company from domain.
   * Throws to block creation if a duplicate above threshold is detected.
   */
  static async runPreCreate(
    input: AnyRecord,
    services: Services,
    monitoringService?: ContactCreationMonitoringService
  ): Promise<AnyRecord> {
    const data: AnyRecord = { ...(input || {}) };

    // Start overall monitoring
    const orchestrationId = monitoringService
      ? await monitoringService.startOperation('contact_creation', {
          feature: 'contact-creation-orchestration',
          userId: data.userId || 'system',
        })
      : null;

    // 1) Deduplication (server-side enforcement)
    // Try vector-based deduplication first, fall back to LLM if not available
    logger.debug('ContactCreateOrchestrator: Starting deduplication check', {
      firstName: data.firstName,
      lastName: data.lastName,
      email: findPrimaryEmail(data),
    });
    const vectorDedupService: any = (services as any)
      .contactVectorDeduplicationService;
    const llmDedupService: any = (services as any).contactDeduplicationService;

    let dedupService = vectorDedupService;
    let dedupResult: any = null;

    // Use vector deduplication if available and ready
    if (
      vectorDedupService &&
      typeof vectorDedupService.isReady === 'function' &&
      vectorDedupService.isReady()
    ) {
      logger.debug('Using vector-based deduplication');
      dedupService = vectorDedupService;
    } else if (
      llmDedupService &&
      typeof llmDedupService.checkForDuplicates === 'function'
    ) {
      logger.debug(
        'Vector deduplication not ready, using LLM-based deduplication'
      );
      dedupService = llmDedupService;
    }

    if (dedupService && typeof dedupService.checkForDuplicates === 'function') {
      const unified = buildUnifiedForDedup(data);
      logger.debug('ContactCreateOrchestrator: Calling checkForDuplicates', {
        serviceType: dedupService.constructor.name,
        unified,
      });

      // Add timeout to prevent hanging
      let timeoutId: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('Deduplication timeout')),
          15000
        ); // 15 second timeout
      });

      try {
        dedupResult = await Promise.race([
          dedupService.checkForDuplicates(unified),
          timeoutPromise,
        ]);
      } finally {
        // Clean up the timeout to prevent open handles
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
      logger.debug('ContactCreateOrchestrator: Deduplication result', {
        hasDuplicates: dedupResult?.hasDuplicates,
        confidence: dedupResult?.confidence,
      });
      const cfg =
        typeof dedupService.getConfig === 'function'
          ? dedupService.getConfig()
          : { confidenceThreshold: 85, similarityThreshold: 0.85 };

      // Use appropriate threshold based on service type
      const blockThreshold: number =
        cfg.similarityThreshold !== undefined
          ? cfg.similarityThreshold * 100 // Convert vector similarity to percentage
          : typeof cfg.confidenceThreshold === 'number'
            ? cfg.confidenceThreshold
            : 85;

      if (
        dedupResult?.hasDuplicates &&
        (dedupResult.confidence || 0) >= blockThreshold
      ) {
        if (orchestrationId && monitoringService) {
          await monitoringService.completeOperation(
            orchestrationId,
            false,
            undefined,
            `Duplicate detected with confidence ${Math.round(dedupResult.confidence || 0)}%`
          );
        }
        throw new Error(
          `Duplicate detected with confidence ${Math.round(dedupResult.confidence || 0)}%`
        );
      }
    }

    // 2) Company extraction
    // 2a) Prefer LLM-based decision (existing vs new)
    logger.debug('ContactCreateOrchestrator: Starting company extraction');
    const companyLLM: any = (services as any).companyLLMExtractionService;
    const companyService: any = (services as any).companyService;
    let llmHandled = false;
    if (
      companyLLM &&
      typeof companyLLM.extractOrCreateFromInput === 'function'
    ) {
      try {
        logger.debug(
          'ContactCreateOrchestrator: Calling companyLLM.extractOrCreateFromInput'
        );
        // Add timeout to prevent hanging
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(
            () => reject(new Error('Company LLM extraction timeout')),
            10000
          ); // 10 second timeout
        });

        const llmRes = await Promise.race([
          companyLLM.extractOrCreateFromInput({
            email: findPrimaryEmail(data),
            company: data.company,
          }),
          timeoutPromise,
        ]);
        logger.debug(
          'ContactCreateOrchestrator: Company LLM extraction completed',
          {
            success: llmRes?.success,
            hasData: !!llmRes?.data,
          }
        );
        if (llmRes?.success && llmRes.data) {
          logger.debug('orchestration.company.llm.result', {
            data: llmRes.data,
          });
          if (llmRes.data.id) {
            data.company_id = llmRes.data.id;
          } else if (
            (llmRes.data.name || llmRes.data.domain) &&
            companyService &&
            typeof companyService.create === 'function'
          ) {
            // Create company when only name/domain is available
            try {
              const created = await companyService.create({
                name: llmRes.data.name || data.company || '',
                domain:
                  llmRes.data.domain ||
                  extractDomainFromEmail(findPrimaryEmail(data)),
              });
              if (created?.success && created.data?.id) {
                data.company_id = created.data.id;
              }
            } catch (ce) {
              logger.debug('orchestration.company.llm.create_failed', {
                e: ce instanceof Error ? ce.message : String(ce),
              });
            }
          }
          if (!data.company && llmRes.data.name)
            data.company = llmRes.data.name;
          llmHandled = true;
        }
      } catch (e) {
        logger.warn(
          'ContactCreateOrchestrator: Company LLM extraction failed, will try legacy',
          {
            error: e instanceof Error ? e.message : String(e),
          }
        );
        // non-fatal, will try legacy
      }
    }

    // 2b) Fallback to rule-based from email domain
    if (!llmHandled) {
      const primaryEmail = findPrimaryEmail(data);
      const companyExtractor: any = (services as any).companyExtractionService;
      if (
        companyExtractor &&
        typeof companyExtractor.extractFromEmail === 'function' &&
        primaryEmail
      ) {
        try {
          const compRes = await companyExtractor.extractFromEmail(primaryEmail);
          logger.debug('orchestration.company.rule.result', {
            data: compRes?.data,
          });
          if (compRes?.success && compRes.data) {
            const domain =
              compRes.data.domain || extractDomainFromEmail(primaryEmail);
            if (compRes.data.id) {
              data.company_id = compRes.data.id;
            } else if (
              (compRes.data.name || domain) &&
              companyService &&
              typeof companyService.create === 'function'
            ) {
              try {
                const created = await companyService.create({
                  name: compRes.data.name || data.company || '',
                  domain,
                });
                if (created?.success && created.data?.id) {
                  data.company_id = created.data.id;
                }
              } catch (ce) {
                logger.debug('orchestration.company.rule.create_failed', {
                  e: ce instanceof Error ? ce.message : String(ce),
                });
              }
            }
            if (!data.company && compRes.data.name) {
              data.company = compRes.data.name;
            }
          }
        } catch (err) {
          logger.debug('Company extraction failed (non-fatal):', {
            err: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Complete orchestration monitoring
    if (orchestrationId && monitoringService) {
      await monitoringService.completeOperation(orchestrationId, true, data);
    }

    logger.debug(
      'ContactCreateOrchestrator: Pre-create orchestration completed successfully'
    );
    return data;
  }

  /**
   * Post-create orchestration: trigger public enrichment and best-effort update.
   * Also trigger company enhancement if company_id is available.
   * Non-blocking; errors are swallowed after logging.
   */
  static async runPostCreate(
    contact: Contact,
    services: Services,
    monitoringService?: ContactCreationMonitoringService
  ): Promise<void> {
    // Update vector index for the new contact (non-blocking)
    const vectorDedupService: any = (services as any)
      .contactVectorDeduplicationService;
    if (
      vectorDedupService &&
      typeof vectorDedupService.updateContactVector === 'function'
    ) {
      vectorDedupService.updateContactVector(contact).catch((error: any) => {
        logger.warn('Failed to update vector index for new contact', {
          contactId: contact.id,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    // Start LinkedIn enrichment monitoring
    const enrichmentId = monitoringService
      ? await monitoringService.startOperation('linkedin_enrichment', {
          feature: 'post-create-linkedin-enrichment',
          contactId: contact.id,
          userId: 'system',
        })
      : null;
    const publicLinkedIn: any = (services as any).publicLinkedInScraperService;
    const contactService: any = (services as any).contactService;
    const companyService: any = (services as any).companyService;

    // Profile enhancement (LinkedIn/public)
    logger.info('orchestration.postCreate.profileEnhancement.start', {
      contactId: contact.id,
      hasService: !!(
        publicLinkedIn && typeof publicLinkedIn.enhanceContact === 'function'
      ),
    });
    if (publicLinkedIn && typeof publicLinkedIn.enhanceContact === 'function') {
      try {
        const enrich = await publicLinkedIn.enhanceContact({
          name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
          email: (contact as any).email || null,
          linkedinUrl:
            (contact as any).linkedin_url || (contact as any).linkedin || null,
        });
        if (
          enrich?.success &&
          enrich.data &&
          contactService &&
          typeof contactService.update === 'function'
        ) {
          const updates: any = {};
          if (enrich.data.jobTitle && !(contact as any).job_title)
            updates.job_title = enrich.data.jobTitle;
          if (enrich.data.linkedinUrl && !(contact as any).linkedin_url)
            updates.linkedin_url = enrich.data.linkedinUrl;
          if (Object.keys(updates).length > 0) {
            try {
              await contactService.update(contact.id as any, updates);
            } catch (e) {
              logger.debug('Post-create update failed (non-fatal):', {
                e: e instanceof Error ? e.message : String(e),
              });
            }
          }
        }
        logger.info('orchestration.postCreate.profileEnhancement.completed', {
          contactId: contact.id,
          success: !!(enrich && enrich.success),
        });
        if (enrichmentId && monitoringService) {
          await monitoringService.completeOperation(enrichmentId, true, enrich);
        }
      } catch (e) {
        const errorMessage = e instanceof Error ? e.message : String(e);
        logger.debug('Public enrichment failed (non-fatal):', {
          e: errorMessage,
        });
        logger.info('orchestration.postCreate.profileEnhancement.failed', {
          contactId: contact.id,
          error: errorMessage,
        });
        if (enrichmentId && monitoringService) {
          await monitoringService.completeOperation(
            enrichmentId,
            false,
            undefined,
            errorMessage
          );
        }
      }
    } else if (enrichmentId && monitoringService) {
      await monitoringService.completeOperation(
        enrichmentId,
        false,
        undefined,
        'LinkedIn service not available'
      );
      logger.info('orchestration.postCreate.profileEnhancement.skipped', {
        contactId: contact.id,
        reason: 'service_unavailable',
      });
    }

    // Company enhancement (CEO, revenue, location, sector, etc.)
    logger.info('orchestration.postCreate.companyEnhancement.start', {
      contactId: contact.id,
      hasCompanyId: !!(contact as any).company_id,
      hasService: !!(
        companyService && typeof companyService.enhanceCompany === 'function'
      ),
    });
    try {
      const companyId = (contact as any).company_id;
      if (
        companyId &&
        companyService &&
        typeof companyService.enhanceCompany === 'function'
      ) {
        void companyService
          .enhanceCompany(companyId)
          .then((res: any) =>
            logger.info(
              'orchestration.postCreate.companyEnhancement.completed',
              {
                contactId: contact.id,
                companyId,
                success: !!(res && res.success),
              }
            )
          )
          .catch((e: any) =>
            logger.debug('Company enhancement failed (non-fatal)', {
              contactId: contact.id,
              companyId,
              e: e instanceof Error ? e.message : String(e),
            })
          );
      } else {
        logger.info('orchestration.postCreate.companyEnhancement.skipped', {
          contactId: contact.id,
          reason: companyId ? 'service_unavailable' : 'no_company_id',
        });
      }
    } catch (e) {
      logger.debug('Company enhancement post-create failed (non-fatal):', {
        e: e instanceof Error ? e.message : String(e),
      });
    }
  }

  /**
   * Post-merge orchestration: run both profile enhancement and company enhancement for the merged contact.
   * Non-blocking; errors are swallowed after logging.
   */
  static async runPostMerge(
    mergedContact: Contact,
    services: Services
  ): Promise<void> {
    // Reuse post-create logic to keep behavior consistent
    try {
      await this.runPostCreate(mergedContact, services);
    } catch (e) {
      logger.debug(
        'Post-merge orchestration encountered an error (non-fatal):',
        { e: e instanceof Error ? e.message : String(e) }
      );
    }
  }
}

export default ContactCreateOrchestrator;

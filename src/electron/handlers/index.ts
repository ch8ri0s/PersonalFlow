import { IpcMain } from 'electron';
import { Services } from '../../types/serviceManager';
import { logger } from '../../utils/logger';

// Re-export legacy handler registration functions for backward compatibility
export { registerSystemHandlers } from './systemHandlers';
export { registerContactHandlers } from './contactHandlers';
export { registerOrganizationHandlers } from './organizationHandlers';
export { registerAIHandlers } from './aiHandlers';
export { registerContactEnhancementHandlers } from './contactEnhancementHandlers';
export { registerLinkedInScraperHandlers } from './LinkedInScraperHandlers';
export { registerCompanyTrackingHandlers } from './companyTrackingHandlers';
export { registerEnrichmentHandlers } from './enrichmentHandlers';
export { registerOpikHandlers } from './opikHandlers';
export { registerPostHogHandlers } from './postHogHandlers';
export { registerGmailHandlers } from './gmailHandlers';
export { registerCompanyAnalysisHandlers } from './companyAnalysisHandlers';
export { registerPromptHandlers } from './promptHandlers';
export { registerPerformanceHandlers } from './performanceHandlers';

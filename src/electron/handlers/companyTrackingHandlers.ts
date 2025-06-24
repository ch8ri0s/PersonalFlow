/**
 * Company tracking IPC handlers
 * Handles all IPC requests related to company tracking and AI-powered sector clustering
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { CompanyTrackingService } from '../../services/CompanyTrackingService';

/**
 * Register company tracking related IPC handlers
 */
export function registerCompanyTrackingHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];
  const { companyTrackingService } = services;

  if (!companyTrackingService) {
    logger.warn('Company tracking service not available, skipping company tracking handlers registration');
    return registeredEvents;
  }

  try {
    // Process all contacts for company tracking
    ipcMain.handle('company:processAllContacts', async () => {
      try {
        logger.info('IPC: Processing all contacts for company tracking');
        const result = await companyTrackingService.processAllContacts();
        logger.info('IPC: Company processing completed', result);
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error processing contacts for company tracking:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push('company:processAllContacts');

    // AI sector clustering
    ipcMain.handle('company:clusterSectors', async () => {
      try {
        logger.info('IPC: Starting AI sector clustering');
        const result = await companyTrackingService.batchClusterSectors();
        logger.info('IPC: AI clustering completed', result);
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error clustering company sectors:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push('company:clusterSectors');

    // Reset companies with "Other/General" classification for re-clustering
    ipcMain.handle('company:resetClassification', async () => {
      try {
        logger.info('IPC: Resetting companies with Other/General classification');
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        // Count companies before reset
        const beforeCount = await services.db.dbGet(
          'SELECT COUNT(*) as count FROM companies WHERE industry = ? AND sector = ?',
          ['Other', 'General']
        );

        // Reset companies with "Other/General" to NULL
        const result = await services.db.dbRun(
          'UPDATE companies SET industry = NULL, sector = NULL WHERE industry = ? AND sector = ?',
          ['Other', 'General']
        );

        const resetInfo = {
          companiesReset: beforeCount?.count || 0,
          changesApplied: result?.changes || 0
        };

        logger.info('IPC: Companies classification reset completed', resetInfo);
        return resetInfo;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error resetting company classification:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push('company:resetClassification');

    // Get company statistics
    ipcMain.handle('company:getStats', async () => {
      try {
        logger.info('IPC: Getting company statistics');
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        const totalCompanies = await services.db.dbGet('SELECT COUNT(*) as count FROM companies');
        const totalEmployments = await services.db.dbGet('SELECT COUNT(*) as count FROM people_companies');
        const sectorBreakdown = await services.db.dbAll(`
          SELECT industry, sector, COUNT(*) as count 
          FROM companies 
          WHERE industry IS NOT NULL AND industry != ''
          GROUP BY industry, sector
          ORDER BY industry, count DESC
        `);
        
        const stats = {
          totalCompanies: totalCompanies?.count || 0,
          totalEmployments: totalEmployments?.count || 0,
          sectorBreakdown: sectorBreakdown || []
        };

        logger.info('IPC: Company stats retrieved', stats);
        return stats;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error getting company stats:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push('company:getStats');

    // Get all companies with contact counts for table view
    ipcMain.handle('company:getAllCompanies', async () => {
      try {
        logger.info('IPC: Getting all companies for table view');
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        // First check which columns exist in the companies table
        const tableInfo = await services.db.dbAll(`PRAGMA table_info(companies)`);
        const existingColumns = tableInfo.map((col: any) => col.name);
        
        // Build the SELECT clause dynamically based on existing columns
        const baseColumns = ['c.id', 'c.name', 'c.created_at', 'c.updated_at'];
        const optionalColumns = [
          'c.domain',
          'c.industry', 
          'c.sector',
          'c.website',
          'c.location'
        ];
        
        // Only include columns that actually exist
        const selectColumns = [
          ...baseColumns,
          ...optionalColumns.filter(col => {
            const columnName = col.split('.')[1]; // Remove 'c.' prefix
            return existingColumns.includes(columnName);
          })
        ];

        const companies = await services.db.dbAll(`
          SELECT 
            ${selectColumns.join(', ')},
            COUNT(pc.contact_id) as contact_count
          FROM companies c
          LEFT JOIN people_companies pc ON c.id = pc.company_id
          GROUP BY ${selectColumns.join(', ')}
          ORDER BY contact_count DESC, c.name ASC
        `);
        
        logger.info('IPC: All companies retrieved', { count: companies.length });
        return companies;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error getting all companies:', { error: errorMessage });
        throw error;
      }
    });
    registeredEvents.push('company:getAllCompanies');

    // Get contacts by company ID
    ipcMain.handle('company:getContactsByCompanyId', async (event, companyId: string) => {
      try {
        logger.info('IPC: Getting contacts by company ID', { companyId });
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        const contacts = await services.db.dbAll(`
          SELECT 
            c.id,
            c.first_name,
            c.last_name,
            c.job_title,
            c.linkedin,
            c.avatar_url,
            pc.role,
            pc.start_date,
            pc.end_date,
            pc.is_primary,
            pc.created_at as employment_created_at
          FROM contacts c
          JOIN people_companies pc ON c.id = pc.contact_id
          WHERE pc.company_id = ?
          ORDER BY pc.is_primary DESC, c.last_name ASC, c.first_name ASC
        `, [companyId]);
        
        logger.info('IPC: Contacts by company ID retrieved', { companyId, count: contacts.length });
        return contacts;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error getting contacts by company ID:', { error: errorMessage, companyId });
        throw error;
      }
    });
    registeredEvents.push('company:getContactsByCompanyId');

    // Track company by domain
    ipcMain.handle('company:trackByDomain', async (event, email: string) => {
      try {
        logger.info('IPC: Tracking company by domain', { email });
        const result = await companyTrackingService.trackByDomain(email);
        logger.info('IPC: Domain tracking completed', { email, success: !!result });
        return { success: !!result, data: result };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error tracking company by domain:', { error: errorMessage, email });
        throw error;
      }
    });
    registeredEvents.push('company:trackByDomain');

    // Get contact company history
    ipcMain.handle('company:getHistory', async (event, contactId: string) => {
      try {
        logger.info('IPC: Getting contact company history', { contactId });
        const result = await companyTrackingService.getContactCompanyHistory(contactId);
        logger.info('IPC: Contact company history retrieved', { contactId });
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error getting contact company history:', { error: errorMessage, contactId });
        throw error;
      }
    });
    registeredEvents.push('company:getHistory');

    // Link contact to company
    ipcMain.handle('company:linkContact', async (event, data: any) => {
      try {
        logger.info('IPC: Linking contact to company', data);
        const result = await companyTrackingService.linkContactToCompany(
          data.contactId,
          data.companyId,
          data.options || {}
        );
        logger.info('IPC: Contact linked to company successfully', { contactId: data.contactId, companyId: data.companyId });
        return result;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error linking contact to company:', { error: errorMessage, data });
        throw error;
      }
    });
    registeredEvents.push('company:linkContact');

    // Get company bookmark status
    ipcMain.handle('company:getBookmarkStatus', async (event, companyId: string) => {
      try {
        logger.info('IPC: Getting company bookmark status', { companyId });
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        // Check if company is bookmarked by looking for a bookmark record
        const bookmark = await services.db.dbGet(`
          SELECT 1 FROM company_bookmarks 
          WHERE company_id = ?
        `, [companyId]);
        
        const isBookmarked = !!bookmark;
        logger.info('IPC: Company bookmark status retrieved', { companyId, isBookmarked });
        return { success: true, data: isBookmarked };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error getting company bookmark status:', { error: errorMessage, companyId });
        return { success: false, data: false, message: errorMessage };
      }
    });
    registeredEvents.push('company:getBookmarkStatus');

    // Toggle company bookmark
    ipcMain.handle('company:toggleBookmark', async (event, companyId: string) => {
      try {
        logger.info('IPC: Toggling company bookmark', { companyId });
        
        if (!services.db) {
          throw new Error('Database service not available');
        }

        // Check current bookmark status
        const existingBookmark = await services.db.dbGet(`
          SELECT id FROM company_bookmarks 
          WHERE company_id = ?
        `, [companyId]);

        let isBookmarked: boolean;

        if (existingBookmark) {
          // Remove bookmark
          await services.db.dbRun(`
            DELETE FROM company_bookmarks 
            WHERE company_id = ?
          `, [companyId]);
          isBookmarked = false;
        } else {
          // Add bookmark
          const bookmarkId = `bookmark_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          await services.db.dbRun(`
            INSERT INTO company_bookmarks (id, company_id, created_at)
            VALUES (?, ?, datetime('now'))
          `, [bookmarkId, companyId]);
          isBookmarked = true;
        }
        
        logger.info('IPC: Company bookmark toggled', { companyId, isBookmarked });
        return { success: true, data: isBookmarked };
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error('IPC: Error toggling company bookmark:', { error: errorMessage, companyId });
        return { success: false, message: errorMessage };
      }
    });
    registeredEvents.push('company:toggleBookmark');

    logger.info('Company tracking IPC handlers registered successfully', { events: registeredEvents });
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register company tracking handlers:', { error: errorMessage });
    throw error;
  }
} 
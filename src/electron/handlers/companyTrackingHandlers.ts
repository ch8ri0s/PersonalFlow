/**
 * Company tracking IPC handlers
 * Handles all IPC requests related to company tracking and AI-powered sector clustering using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { CompanyTrackingService } from '../../services/CompanyTrackingService';
import { HandlerFactory } from './HandlerFactory';

/**
 * Company tracking service wrapper for HandlerFactory
 */
class CompanyTrackingServiceWrapper {
  constructor(
    private companyTrackingService: CompanyTrackingService,
    private db: any
  ) {}

  async processAllContacts() {
    logger.info('IPC: Processing all contacts for company tracking');
    const result = await this.companyTrackingService.processAllContacts();
    logger.info('IPC: Company processing completed', result);
    return result;
  }

  async clusterSectors() {
    logger.info('IPC: Starting AI sector clustering');
    const result = await this.companyTrackingService.batchClusterSectors();
    logger.info('IPC: AI clustering completed', result);
    return result;
  }

  async resetClassification() {
    logger.info('IPC: Resetting companies with Other/General classification');
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    // Count companies before reset
    const beforeCount = await this.db.dbGet(
      'SELECT COUNT(*) as count FROM companies WHERE industry = ? AND sector = ?',
      ['Other', 'General']
    );

    // Reset companies with "Other/General" to NULL
    const result = await this.db.dbRun(
      'UPDATE companies SET industry = NULL, sector = NULL WHERE industry = ? AND sector = ?',
      ['Other', 'General']
    );

    const resetInfo = {
      companiesReset: beforeCount?.count || 0,
      changesApplied: result?.changes || 0
    };

    logger.info('IPC: Companies classification reset completed', resetInfo);
    return resetInfo;
  }

  async getStats() {
    logger.info('IPC: Getting company statistics');
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    const totalCompanies = await this.db.dbGet('SELECT COUNT(*) as count FROM companies');
    const totalEmployments = await this.db.dbGet('SELECT COUNT(*) as count FROM people_companies');
    const sectorBreakdown = await this.db.dbAll(`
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
  }

  async getAllCompanies() {
    logger.info('IPC: Getting all companies for table view');
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    // First check which columns exist in the companies table
    const tableInfo = await this.db.dbAll(`PRAGMA table_info(companies)`);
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

    const companies = await this.db.dbAll(`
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
  }

  async getContactsByCompanyId(companyId: string) {
    logger.info('IPC: Getting contacts by company ID', { companyId });
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    const contacts = await this.db.dbAll(`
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
  }

  async trackByDomain(email: string) {
    logger.info('IPC: Tracking company by domain', { email });
    const result = await this.companyTrackingService.trackByDomain(email);
    logger.info('IPC: Domain tracking completed', { email, success: !!result });
    return { success: !!result, data: result };
  }

  async getHistory(contactId: string) {
    logger.info('IPC: Getting contact company history', { contactId });
    const result = await this.companyTrackingService.getContactCompanyHistory(contactId);
    logger.info('IPC: Contact company history retrieved', { contactId });
    return result;
  }

  async linkContact(data: any) {
    logger.info('IPC: Linking contact to company', data);
    const result = await this.companyTrackingService.linkContactToCompany(
      data.contactId,
      data.companyId,
      data.options || {}
    );
    logger.info('IPC: Contact linked to company successfully', { contactId: data.contactId, companyId: data.companyId });
    return result;
  }

  async getBookmarkStatus(companyId: string) {
    logger.info('IPC: Getting company bookmark status', { companyId });
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    // Check if company is bookmarked by looking for a bookmark record
    const bookmark = await this.db.dbGet(`
      SELECT 1 FROM company_bookmarks 
      WHERE company_id = ?
    `, [companyId]);
    
    const isBookmarked = !!bookmark;
    logger.info('IPC: Company bookmark status retrieved', { companyId, isBookmarked });
    return { success: true, data: isBookmarked };
  }

  async toggleBookmark(companyId: string) {
    logger.info('IPC: Toggling company bookmark', { companyId });
    
    if (!this.db) {
      throw new Error('Database service not available');
    }

    // Check current bookmark status
    const existingBookmark = await this.db.dbGet(`
      SELECT id FROM company_bookmarks 
      WHERE company_id = ?
    `, [companyId]);

    let isBookmarked: boolean;

    if (existingBookmark) {
      // Remove bookmark
      await this.db.dbRun(`
        DELETE FROM company_bookmarks 
        WHERE company_id = ?
      `, [companyId]);
      isBookmarked = false;
    } else {
      // Add bookmark
      const bookmarkId = `bookmark_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      await this.db.dbRun(`
        INSERT INTO company_bookmarks (id, company_id, created_at)
        VALUES (?, ?, datetime('now'))
      `, [bookmarkId, companyId]);
      isBookmarked = true;
    }
    
    logger.info('IPC: Company bookmark toggled', { companyId, isBookmarked });
    return { success: true, data: isBookmarked };
  }
}

/**
 * Register company tracking related IPC handlers using HandlerFactory pattern
 */
export function registerCompanyTrackingHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];
  const { companyTrackingService, db } = services;

  if (!companyTrackingService) {
    logger.warn('Company tracking service not available, skipping company tracking handlers registration');
    return registeredEvents;
  }

  try {
    const wrapper = new CompanyTrackingServiceWrapper(companyTrackingService, db);
    // Process all contacts for company tracking
    const processAllContactsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:processAllContacts',
      () => wrapper.processAllContacts(),
      {
        context: 'Company Tracking Handler',
        operation: 'Process All Contacts'
      }
    );
    registeredEvents.push(processAllContactsEvent);

    // AI sector clustering
    const clusterSectorsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:clusterSectors',
      () => wrapper.clusterSectors(),
      {
        context: 'Company Tracking Handler',
        operation: 'Cluster Sectors'
      }
    );
    registeredEvents.push(clusterSectorsEvent);

    // Reset companies with "Other/General" classification for re-clustering
    const resetClassificationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:resetClassification',
      () => wrapper.resetClassification(),
      {
        context: 'Company Tracking Handler',
        operation: 'Reset Classification'
      }
    );
    registeredEvents.push(resetClassificationEvent);

    // Get company statistics
    const getStatsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:getStats',
      () => wrapper.getStats(),
      {
        context: 'Company Tracking Handler',
        operation: 'Get Company Statistics'
      }
    );
    registeredEvents.push(getStatsEvent);

    // Get all companies with contact counts for table view
    const getAllCompaniesEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:getAllCompanies',
      () => wrapper.getAllCompanies(),
      {
        context: 'Company Tracking Handler',
        operation: 'Get All Companies'
      }
    );
    registeredEvents.push(getAllCompaniesEvent);

    // Get contacts by company ID
    const getContactsByCompanyIdEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:getContactsByCompanyId',
      (companyId: string) => wrapper.getContactsByCompanyId(companyId),
      {
        context: 'Company Tracking Handler',
        operation: 'Get Contacts by Company ID',
        requiredParams: ['companyId'],
        validateParams: (args) => {
          const [companyId] = args;
          return typeof companyId === 'string' && companyId.length > 0;
        }
      }
    );
    registeredEvents.push(getContactsByCompanyIdEvent);

    // Track company by domain
    const trackByDomainEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:trackByDomain',
      (email: string) => wrapper.trackByDomain(email),
      {
        context: 'Company Tracking Handler',
        operation: 'Track Company by Domain',
        requiredParams: ['email'],
        validateParams: (args) => {
          const [email] = args;
          return typeof email === 'string' && email.includes('@');
        }
      }
    );
    registeredEvents.push(trackByDomainEvent);

    // Get contact company history
    const getHistoryEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:getHistory',
      (contactId: string) => wrapper.getHistory(contactId),
      {
        context: 'Company Tracking Handler',
        operation: 'Get Contact Company History',
        requiredParams: ['contactId'],
        validateParams: (args) => {
          const [contactId] = args;
          return typeof contactId === 'string' && contactId.length > 0;
        }
      }
    );
    registeredEvents.push(getHistoryEvent);

    // Link contact to company
    const linkContactEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:linkContact',
      (data: any) => wrapper.linkContact(data),
      {
        context: 'Company Tracking Handler',
        operation: 'Link Contact to Company',
        requiredParams: ['data'],
        validateParams: (args) => {
          const [data] = args;
          return data && typeof data === 'object' && 
                 typeof data.contactId === 'string' && data.contactId.length > 0 &&
                 typeof data.companyId === 'string' && data.companyId.length > 0;
        }
      }
    );
    registeredEvents.push(linkContactEvent);

    // Get company bookmark status
    const getBookmarkStatusEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:getBookmarkStatus',
      (companyId: string) => wrapper.getBookmarkStatus(companyId),
      {
        context: 'Company Tracking Handler',
        operation: 'Get Bookmark Status',
        requiredParams: ['companyId'],
        validateParams: (args) => {
          const [companyId] = args;
          return typeof companyId === 'string' && companyId.length > 0;
        }
      }
    );
    registeredEvents.push(getBookmarkStatusEvent);

    // Toggle company bookmark
    const toggleBookmarkEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'company:toggleBookmark',
      (companyId: string) => wrapper.toggleBookmark(companyId),
      {
        context: 'Company Tracking Handler',
        operation: 'Toggle Company Bookmark',
        requiredParams: ['companyId'],
        validateParams: (args) => {
          const [companyId] = args;
          return typeof companyId === 'string' && companyId.length > 0;
        }
      }
    );
    registeredEvents.push(toggleBookmarkEvent);

    logger.info('Company tracking IPC handlers registered successfully using HandlerFactory:', {
      events: registeredEvents
    });
    
    return registeredEvents;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to register company tracking handlers:', { error: errorMessage });
    throw error;
  }
} 
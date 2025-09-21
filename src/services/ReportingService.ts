import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { logger } from '../utils/logger';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';

/**
 * Interface for database service
 */
interface DatabaseService {
  query(sql: string, params?: any[]): Promise<any[]>;
}

/**
 * Interface for contact service
 */
interface ContactService {
  getContacts(options?: any): Promise<any>;
}

/**
 * Service for generating reports and analytics dashboards
 */
export default class ReportingService {
  private db: DatabaseService;
  private contactService: ContactService;
  private reportsDir: string;
  private initialized: boolean;

  /**
   * Initialize the reporting service
   * @param databaseService - The database service instance
   * @param contactService - The contact service instance
   */
  constructor(
    databaseService: DatabaseService,
    contactService: ContactService
  ) {
    this.db = databaseService;
    this.contactService = contactService;
    // Initialize reportsDir lazily to avoid calling app.getPath before app is ready
    this.reportsDir = '';
    this.initialized = false;
  }

  /**
   * Get the reports directory path, initializing it if needed
   */
  private getReportsDir(): string {
    if (!this.reportsDir) {
      this.reportsDir = path.join(app.getPath('userData'), 'reports');
    }
    return this.reportsDir;
  }

  /**
   * Initialize the reporting service
   */
  async initialize(): Promise<void> {
    try {
      // Create reports directory if it doesn't exist
      const reportsDir = this.getReportsDir();
      if (!fs.existsSync(reportsDir)) {
        fs.mkdirSync(reportsDir, { recursive: true });
      }

      this.initialized = true;
      logger.info('Reporting service initialized');
    } catch (error) {
      logger.error('Failed to initialize reporting service:', { error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  /**
   * Get contact growth metrics over time
   * @param options - Options for the report
   * @returns Contact growth metrics
   */
  async getContactGrowthMetrics(
    options: {
      timeframe?: 'daily' | 'weekly' | 'monthly' | 'yearly';
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<ServiceResult<any>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      const timeframe = options.timeframe || 'monthly';
      const endDate = options.endDate || new Date();

      // Default to 1 year ago if not specified
      const defaultStartDate = new Date();
      defaultStartDate.setFullYear(defaultStartDate.getFullYear() - 1);
      const startDate = options.startDate || defaultStartDate;

      // Query database for contacts created in the given timeframe
      let query: string;
      const params = [startDate.toISOString(), endDate.toISOString()];

      switch (timeframe) {
        case 'daily':
          query = `
            SELECT 
              strftime('%Y-%m-%d', created_at) as period,
              COUNT(*) as count
            FROM contacts
            WHERE created_at BETWEEN ? AND ?
            GROUP BY period
            ORDER BY period
          `;
          break;
        case 'weekly':
          query = `
            SELECT 
              strftime('%Y-%W', created_at) as period,
              COUNT(*) as count
            FROM contacts
            WHERE created_at BETWEEN ? AND ?
            GROUP BY period
            ORDER BY period
          `;
          break;
        case 'yearly':
          query = `
            SELECT 
              strftime('%Y', created_at) as period,
              COUNT(*) as count
            FROM contacts
            WHERE created_at BETWEEN ? AND ?
            GROUP BY period
            ORDER BY period
          `;
          break;
        case 'monthly':
        default:
          query = `
            SELECT 
              strftime('%Y-%m', created_at) as period,
              COUNT(*) as count
            FROM contacts
            WHERE created_at BETWEEN ? AND ?
            GROUP BY period
            ORDER BY period
          `;
          break;
      }

      const results = await this.db.query(query, params);

      // Get total contact count
      const totalQuery = `SELECT COUNT(*) as total FROM contacts`;
      const totalResult = await this.db.query(totalQuery);
      const totalContacts = totalResult.length > 0 ? totalResult[0].total : 0;

      return ServiceResultBuilder.success({
        timeframe,
        startDate,
        endDate,
        total: totalContacts,
        data: results,
      });
    } catch (error) {
      logger.error('Error getting contact growth metrics:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to get contact growth metrics');
    }
  }

  /**
   * Get activity metrics (interactions, notes, reminders)
   * @param options - Options for the report
   * @returns Activity metrics
   */
  async getActivityMetrics(
    options: {
      timeframe?: 'daily' | 'weekly' | 'monthly' | 'yearly';
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<ServiceResult<any>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      const timeframe = options.timeframe || 'monthly';
      const endDate = options.endDate || new Date();

      // Default to 3 months ago if not specified
      const defaultStartDate = new Date();
      defaultStartDate.setMonth(defaultStartDate.getMonth() - 3);
      const startDate = options.startDate || defaultStartDate;

      // Determine the appropriate date format based on timeframe
      let dateFormat: string;
      switch (timeframe) {
        case 'daily':
          dateFormat = '%Y-%m-%d';
          break;
        case 'weekly':
          dateFormat = '%Y-%W';
          break;
        case 'yearly':
          dateFormat = '%Y';
          break;
        case 'monthly':
        default:
          dateFormat = '%Y-%m';
          break;
      }

      // Query for notes activity
      const notesQuery = `
        SELECT 
          strftime('${dateFormat}', created_at) as period,
          COUNT(*) as count
        FROM notes
        WHERE created_at BETWEEN ? AND ?
        GROUP BY period
        ORDER BY period
      `;

      // Query for reminders activity
      const remindersQuery = `
        SELECT 
          strftime('${dateFormat}', created_at) as period,
          COUNT(*) as count
        FROM reminders
        WHERE created_at BETWEEN ? AND ?
        GROUP BY period
        ORDER BY period
      `;

      // Execute queries
      const params = [startDate.toISOString(), endDate.toISOString()];
      const notesResults = await this.db.query(notesQuery, params);
      const remindersResults = await this.db.query(remindersQuery, params);

      // Get total counts
      const totalNotesQuery = `SELECT COUNT(*) as total FROM notes`;
      const totalRemindersQuery = `SELECT COUNT(*) as total FROM reminders`;

      const totalNotesResult = await this.db.query(totalNotesQuery);
      const totalRemindersResult = await this.db.query(totalRemindersQuery);

      const totalNotes =
        totalNotesResult.length > 0 ? totalNotesResult[0].total : 0;
      const totalReminders =
        totalRemindersResult.length > 0 ? totalRemindersResult[0].total : 0;

      return ServiceResultBuilder.success({
        timeframe,
        startDate,
        endDate,
        totals: {
          notes: totalNotes,
          reminders: totalReminders,
        },
        data: {
          notes: notesResults,
          reminders: remindersResults,
        },
      });
    } catch (error) {
      logger.error('Error getting activity metrics:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to get activity metrics');
    }
  }

  /**
   * Get contact segmentation metrics
   * @returns Contact segmentation data
   */
  async getContactSegmentation(): Promise<ServiceResult<any>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      // Query for company distribution
      const companyQuery = `
        SELECT 
          company,
          COUNT(*) as count
        FROM contacts
        WHERE company IS NOT NULL AND company != ''
        GROUP BY company
        ORDER BY count DESC
        LIMIT 10
      `;

      // Query for job title distribution
      const titleQuery = `
        SELECT 
          job_title,
          COUNT(*) as count
        FROM contacts
        WHERE job_title IS NOT NULL AND job_title != ''
        GROUP BY job_title
        ORDER BY count DESC
        LIMIT 10
      `;

      const companyResults = await this.db.query(companyQuery);
      const titleResults = await this.db.query(titleQuery);

      // Calculate percentages
      const totalContactsQuery = `SELECT COUNT(*) as total FROM contacts`;
      const totalResult = await this.db.query(totalContactsQuery);
      const totalContacts = totalResult[0].total;

      // Add percentage to company results
      companyResults.forEach((item) => {
        item.percentage = Math.round((item.count / totalContacts) * 100);
      });

      // Add percentage to title results
      titleResults.forEach((item) => {
        item.percentage = Math.round((item.count / totalContacts) * 100);
      });

      return ServiceResultBuilder.success({
        companies: companyResults,
        jobTitles: titleResults,
        totalContacts,
      });
    } catch (error) {
      logger.error('Error getting contact segmentation:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to get contact segmentation');
    }
  }

  /**
   * Get follow-up effectiveness metrics
   * @returns Follow-up effectiveness data
   */
  async getFollowUpEffectiveness(): Promise<ServiceResult<any>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      // Query for reminder completion rate
      const reminderQuery = `
        SELECT 
          completed,
          COUNT(*) as count
        FROM reminders
        GROUP BY completed
      `;

      const reminderResults = await this.db.query(reminderQuery);

      // Calculate completion rate
      const completed =
        reminderResults.find((r) => r.completed === 1)?.count || 0;
      const pending =
        reminderResults.find((r) => r.completed === 0)?.count || 0;
      const total = completed + pending;

      const completionRate =
        total > 0 ? Math.round((completed / total) * 100) : 0;

      // Query for average follow-up time
      const avgTimeQuery = `
        SELECT 
          AVG(julianday(completed_at) - julianday(created_at)) as avg_days
        FROM reminders
        WHERE completed = 1 AND completed_at IS NOT NULL
      `;

      const avgTimeResult = await this.db.query(avgTimeQuery);
      const avgFollowUpTime = avgTimeResult[0]?.avg_days || 0;

      // Query for follow-up outcomes (contact response rate)
      // This is a placeholder - in a real system, we would track outcomes
      const outcomesData = {
        responded: 65, // Placeholder percentage
        meeting: 30, // Placeholder percentage
        conversion: 15, // Placeholder percentage
      };

      return ServiceResultBuilder.success({
        completion: {
          total,
          completed,
          pending,
          completionRate,
        },
        timing: {
          averageDays: Math.round(avgFollowUpTime * 10) / 10, // Round to 1 decimal place
        },
        outcomes: outcomesData,
      });
    } catch (error) {
      logger.error('Error getting follow-up effectiveness:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to get follow-up effectiveness');
    }
  }

  /**
   * Generate dashboard with all metrics
   * @returns Dashboard data with all metrics
   */
  async generateDashboard(): Promise<ServiceResult<any>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      // Get all metrics in parallel
      const [growth, activity, segmentation, followUp] = await Promise.all([
        this.getContactGrowthMetrics(),
        this.getActivityMetrics(),
        this.getContactSegmentation(),
        this.getFollowUpEffectiveness(),
      ]);

      // Check if any of the metrics failed
      if (!growth.success) return growth;
      if (!activity.success) return activity;
      if (!segmentation.success) return segmentation;
      if (!followUp.success) return followUp;

      // Build the dashboard object
      const dashboard = {
        generatedAt: new Date().toISOString(),
        contactGrowth: growth.data,
        activity: activity.data,
        segmentation: segmentation.data,
        followUpEffectiveness: followUp.data,
      };

      // Save dashboard to file (for persistence)
      const dashboardPath = path.join(this.getReportsDir(), 'latest-dashboard.json');
      fs.writeFileSync(dashboardPath, JSON.stringify(dashboard, null, 2));

      logger.info('Generated dashboard data');
      return ServiceResultBuilder.success(dashboard);
    } catch (error) {
      logger.error('Error generating dashboard:', { error: error instanceof Error ? error.message : String(error) } as Record<string, any>);
      return ServiceResultBuilder.fromError(error, 'Failed to generate dashboard');
    }
  }

  /**
   * Export contacts to CSV
   * @param options - Export options
   * @returns Path to the exported file
   */
  async exportContacts(
    options: {
      format?: 'csv' | 'json';
      fields?: string[];
      filter?: Record<string, any>;
    } = {}
  ): Promise<ServiceResult<string>> {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }

      const format = options.format || 'csv';

      // Default fields to export
      const defaultFields = [
        'id',
        'first_name',
        'last_name',
        'email',
        'phone',
        'company',
        'job_title',
        'created_at',
      ];
      const fields = options.fields || defaultFields;

      // Get contacts
      const contacts = await this.contactService.getContacts(options.filter);

      // Format data for export
      const exportData = Array.isArray(contacts)
        ? contacts
        : contacts.contacts || [];

      // Create filename with timestamp
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `contacts-export-${timestamp}.${format}`;
      const filePath = path.join(this.getReportsDir(), filename);

      // Export based on format
      if (format === 'json') {
        // For JSON, we can just write the data directly
        fs.writeFileSync(filePath, JSON.stringify(exportData, null, 2));
      } else {
        // For CSV, we need to format it properly
        await this.exportToCsv(exportData, filePath, fields);
      }

      logger.info(`Exported ${exportData.length} contacts to ${filePath}`);
      return ServiceResultBuilder.success(filePath);
    } catch (error) {
      logger.error('Error exporting contacts:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to export contacts');
    }
  }

  /**
   * Export data to CSV file
   * @param data - Data to export
   * @param filePath - Path to save the file
   * @param fields - Fields to include in the export
   */
  private async exportToCsv(
    data: any[],
    filePath: string,
    fields: string[] = []
  ): Promise<void> {
    // Generate header row
    const header = fields.join(',');

    // Generate data rows
    const rows = data.map((item) => {
      return fields
        .map((field) => {
          const value = item[field] || '';
          // Handle values with commas by wrapping in quotes
          return value.toString().includes(',') ? `"${value}"` : value;
        })
        .join(',');
    });

    // Combine header and rows
    const csvContent = [header, ...rows].join('\n');

    // Write to file
    fs.writeFileSync(filePath, csvContent);
  }

  /**
   * Get dashboard metrics (alias for generateDashboard)
   * @returns Dashboard data with all metrics
   */
  async getDashboardMetrics(): Promise<ServiceResult<any>> {
    return this.generateDashboard();
  }

  /**
   * Get contact activity for reporting
   * @param startDate - Start date for the report
   * @param endDate - End date for the report
   * @returns Contact activity data
   */
  async getContactActivity(startDate?: string, endDate?: string): Promise<ServiceResult<any>> {
    const options: any = {};
    if (startDate) options.startDate = new Date(startDate);
    if (endDate) options.endDate = new Date(endDate);
    
    return this.getContactGrowthMetrics(options);
  }

  /**
   * Get notes activity for reporting
   * @param startDate - Start date for the report
   * @param endDate - End date for the report
   * @returns Notes activity data
   */
  async getNotesActivity(startDate?: string, endDate?: string): Promise<ServiceResult<any>> {
    try {
      const options: any = {};
      if (startDate) options.startDate = new Date(startDate);
      if (endDate) options.endDate = new Date(endDate);
      
      const activity = await this.getActivityMetrics(options);
      if (!activity.success) return activity;
      
      return ServiceResultBuilder.success(activity.data!.data.notes);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to get notes activity');
    }
  }

  /**
   * Get reminders activity for reporting
   * @param startDate - Start date for the report
   * @param endDate - End date for the report
   * @returns Reminders activity data
   */
  async getRemindersActivity(startDate?: string, endDate?: string): Promise<ServiceResult<any>> {
    try {
      const options: any = {};
      if (startDate) options.startDate = new Date(startDate);
      if (endDate) options.endDate = new Date(endDate);
      
      const activity = await this.getActivityMetrics(options);
      if (!activity.success) return activity;
      
      return ServiceResultBuilder.success(activity.data!.data.reminders);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to get reminders activity');
    }
  }

  /**
   * Generate contact report
   * @returns Contact report data
   */
  async generateContactReport(): Promise<ServiceResult<Record<string, any>>> {
    return this.getContactGrowthMetrics();
  }

  /**
   * Generate activity report
   * @returns Activity report data
   */
  async generateActivityReport(): Promise<ServiceResult<Record<string, any>>> {
    return this.getActivityMetrics();
  }

  /**
   * Generate follow-up report
   * @returns Follow-up report data
   */
  async generateFollowUpReport(): Promise<ServiceResult<Record<string, any>>> {
    return this.getFollowUpEffectiveness();
  }
}

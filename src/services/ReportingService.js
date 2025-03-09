const { app } = require('electron');
const path = require('path');
const fs = require('fs');

/**
 * Service for generating reports and analytics dashboards
 */
class ReportingService {
  /**
   * Initialize the reporting service
   * @param {Object} databaseService - The database service instance
   * @param {Object} contactService - The contact service instance
   */
  constructor(databaseService, contactService) {
    this.db = databaseService;
    this.contactService = contactService;
    this.reportsDir = path.join(app.getPath('userData'), 'reports');
    this.initialized = false;
  }

  /**
   * Initialize the reporting service
   */
  async initialize() {
    try {
      // Create reports directory if it doesn't exist
      if (!fs.existsSync(this.reportsDir)) {
        fs.mkdirSync(this.reportsDir, { recursive: true });
      }
      
      this.initialized = true;
      console.log('Reporting service initialized');
    } catch (error) {
      console.error('Failed to initialize reporting service:', error);
      throw error;
    }
  }

  /**
   * Get contact growth metrics over time
   * @param {Object} options - Options for the report
   * @param {string} options.timeframe - The timeframe for the report (daily, weekly, monthly, yearly)
   * @param {Date} options.startDate - The start date for the report
   * @param {Date} options.endDate - The end date for the report
   * @returns {Object} Contact growth metrics
   */
  async getContactGrowthMetrics(options = {}) {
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
      let query;
      let params = [startDate.toISOString(), endDate.toISOString()];
      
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
      
      return {
        timeframe,
        startDate,
        endDate,
        total: totalContacts,
        data: results
      };
    } catch (error) {
      console.error('Error getting contact growth metrics:', error);
      throw error;
    }
  }

  /**
   * Get activity metrics (interactions, notes, reminders)
   * @param {Object} options - Options for the report
   * @param {string} options.timeframe - The timeframe for the report (daily, weekly, monthly, yearly)
   * @param {Date} options.startDate - The start date for the report
   * @param {Date} options.endDate - The end date for the report
   * @returns {Object} Activity metrics
   */
  async getActivityMetrics(options = {}) {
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
      let dateFormat;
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
      
      const totalNotes = totalNotesResult.length > 0 ? totalNotesResult[0].total : 0;
      const totalReminders = totalRemindersResult.length > 0 ? totalRemindersResult[0].total : 0;
      
      return {
        timeframe,
        startDate,
        endDate,
        totals: {
          notes: totalNotes,
          reminders: totalReminders
        },
        data: {
          notes: notesResults,
          reminders: remindersResults
        }
      };
    } catch (error) {
      console.error('Error getting activity metrics:', error);
      throw error;
    }
  }

  /**
   * Get contact segmentation metrics
   * @returns {Object} Contact segmentation data
   */
  async getContactSegmentation() {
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
      
      // Query for location distribution
      const locationQuery = `
        SELECT 
          location,
          COUNT(*) as count
        FROM contacts
        WHERE location IS NOT NULL AND location != ''
        GROUP BY location
        ORDER BY count DESC
        LIMIT 10
      `;
      
      // Query for tags distribution
      const tagsQuery = `
        SELECT 
          tag,
          COUNT(*) as count
        FROM contact_tags
        GROUP BY tag
        ORDER BY count DESC
        LIMIT 10
      `;
      
      // Execute queries
      const companyResults = await this.db.query(companyQuery);
      const locationResults = await this.db.query(locationQuery);
      const tagsResults = await this.db.query(tagsQuery);
      
      return {
        byCompany: companyResults,
        byLocation: locationResults,
        byTags: tagsResults
      };
    } catch (error) {
      console.error('Error getting contact segmentation:', error);
      throw error;
    }
  }

  /**
   * Get follow-up effectiveness metrics
   * @returns {Object} Follow-up effectiveness data
   */
  async getFollowUpEffectiveness() {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }
      
      // Query for completed vs. overdue reminders
      const remindersStatusQuery = `
        SELECT
          status,
          COUNT(*) as count
        FROM reminders
        GROUP BY status
      `;
      
      // Query for average time to complete follow-ups
      const completionTimeQuery = `
        SELECT 
          AVG(julianday(completed_at) - julianday(due_date)) as avg_days
        FROM reminders
        WHERE status = 'completed' 
          AND completed_at IS NOT NULL 
          AND due_date IS NOT NULL
      `;
      
      // Query for follow-up frequency by contact
      const followUpFrequencyQuery = `
        SELECT
          contact_id,
          COUNT(*) as reminder_count
        FROM reminders
        GROUP BY contact_id
        ORDER BY reminder_count DESC
        LIMIT 10
      `;
      
      // Execute queries
      const statusResults = await this.db.query(remindersStatusQuery);
      const completionTimeResults = await this.db.query(completionTimeQuery);
      const frequencyResults = await this.db.query(followUpFrequencyQuery);
      
      // Process the frequency results to include contact names
      const frequencyWithNames = await Promise.all(frequencyResults.map(async (item) => {
        const contact = await this.contactService.getContactById(item.contact_id);
        return {
          contact_id: item.contact_id,
          contact_name: contact ? `${contact.firstName} ${contact.lastName}` : 'Unknown',
          reminder_count: item.reminder_count
        };
      }));
      
      // Calculate completion rate
      const total = statusResults.reduce((sum, item) => sum + item.count, 0);
      const completed = statusResults.find(item => item.status === 'completed');
      const completionRate = total > 0 ? (completed ? (completed.count / total) * 100 : 0) : 0;
      
      return {
        completionRate: Math.round(completionRate * 10) / 10,
        statusDistribution: statusResults,
        avgCompletionTime: completionTimeResults.length > 0 ? completionTimeResults[0].avg_days : 0,
        topFollowUps: frequencyWithNames
      };
    } catch (error) {
      console.error('Error getting follow-up effectiveness:', error);
      throw error;
    }
  }

  /**
   * Generate a comprehensive dashboard with all metrics
   * @returns {Object} Dashboard data with all metrics
   */
  async generateDashboard() {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }
      
      // Get all metrics
      const contactGrowth = await this.getContactGrowthMetrics();
      const activityMetrics = await this.getActivityMetrics();
      const segmentation = await this.getContactSegmentation();
      const followUpMetrics = await this.getFollowUpEffectiveness();
      
      // Combine all metrics into a dashboard
      const dashboard = {
        generateDate: new Date(),
        contactGrowth,
        activityMetrics,
        segmentation,
        followUpMetrics
      };
      
      // Cache dashboard to a file for faster future access
      const dashboardPath = path.join(this.reportsDir, 'latest_dashboard.json');
      fs.writeFileSync(dashboardPath, JSON.stringify(dashboard, null, 2), 'utf8');
      
      return dashboard;
    } catch (error) {
      console.error('Error generating dashboard:', error);
      throw error;
    }
  }

  /**
   * Export contacts to CSV format
   * @param {Object} options - Export options
   * @param {Array} options.contactIds - Specific contact IDs to export (all if not specified)
   * @param {Array} options.fields - Specific fields to export
   * @param {string} options.format - Export format (csv, json)
   * @returns {string} Path to the exported file
   */
  async exportContacts(options = {}) {
    try {
      if (!this.initialized) {
        throw new Error('Reporting service not initialized');
      }
      
      const format = options.format || 'csv';
      const now = new Date();
      const timestamp = `${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}_${now.getHours().toString().padStart(2, '0')}${now.getMinutes().toString().padStart(2, '0')}`;
      const exportPath = path.join(this.reportsDir, `contacts_export_${timestamp}.${format}`);
      
      // Get contacts data
      let contacts;
      if (options.contactIds && options.contactIds.length > 0) {
        contacts = await Promise.all(options.contactIds.map(id => 
          this.contactService.getContactById(id)
        ));
      } else {
        contacts = await this.contactService.getContacts();
      }
      
      // Filter fields if specified
      if (options.fields && options.fields.length > 0) {
        contacts = contacts.map(contact => {
          const filteredContact = {};
          options.fields.forEach(field => {
            if (contact.hasOwnProperty(field)) {
              filteredContact[field] = contact[field];
            }
          });
          return filteredContact;
        });
      }
      
      // Export based on format
      if (format === 'csv') {
        await this.exportToCsv(contacts, exportPath);
      } else if (format === 'json') {
        fs.writeFileSync(exportPath, JSON.stringify(contacts, null, 2), 'utf8');
      } else {
        throw new Error(`Unsupported export format: ${format}`);
      }
      
      return exportPath;
    } catch (error) {
      console.error('Error exporting contacts:', error);
      throw error;
    }
  }

  /**
   * Helper to export data to CSV format
   * @param {Array} data - The data to export
   * @param {string} filePath - Path to save the CSV file
   */
  async exportToCsv(data, filePath) {
    if (!data || data.length === 0) {
      fs.writeFileSync(filePath, '', 'utf8');
      return;
    }
    
    // Get headers from the first object
    const headers = Object.keys(data[0]);
    
    // Convert data to CSV rows
    const csvRows = [
      // Headers row
      headers.join(','),
      // Data rows
      ...data.map(row => {
        return headers.map(header => {
          const value = row[header];
          
          // Handle different value types
          if (value === null || value === undefined) {
            return '';
          } else if (typeof value === 'object') {
            // Convert objects to JSON string and escape quotes
            return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
          } else if (typeof value === 'string') {
            // Escape quotes in strings
            return `"${value.replace(/"/g, '""')}"`;
          } else {
            return value;
          }
        }).join(',');
      })
    ];
    
    // Write CSV content to file
    fs.writeFileSync(filePath, csvRows.join('\n'), 'utf8');
  }
}

module.exports = ReportingService; 
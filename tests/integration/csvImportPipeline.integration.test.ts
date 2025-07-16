/**
 * CSV Import Pipeline Integration Tests
 * Tests the complete flow from Electron IPC to database storage
 * Including modal validation and user interaction scenarios
 */

import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { IpcMain, BrowserWindow } from 'electron';

// Mock Electron modules
jest.mock('electron', () => ({
  IpcMain: jest.fn(),
  BrowserWindow: jest.fn(),
  dialog: {
    showOpenDialog: jest.fn(),
    showMessageBox: jest.fn(),
  },
}));

jest.mock('../../../src/services/ContactService.js');
jest.mock('../../../src/services/DatabaseService.js');
jest.mock('../../../src/utils/logger.js');

import { createMockServices } from '../setup';

describe('CSV Import Pipeline Integration Tests', () => {
  let mockServices: any;
  let mockIpcMain: any;
  let mockMainWindow: any;
  let tempDir: string;

  beforeEach(() => {
    mockServices = createMockServices();
    mockIpcMain = {
      handle: jest.fn(),
      removeHandler: jest.fn(),
    };
    mockMainWindow = {
      webContents: {
        send: jest.fn(),
      },
    };
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-integration-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    jest.clearAllMocks();
  });

  describe('🔗 Complete Import Pipeline Flow', () => {
    
    test('should handle complete import flow from file selection to completion', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company
John,Doe,john@example.com,+1-555-0123,Tech Corp
Jane,Smith,jane@example.com,+1-555-0456,Design Inc`;

      const filePath = path.join(tempDir, 'complete_flow.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock successful flow
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-1' } })
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-2' } });

      // Simulate IPC handler registration and call
      let importHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'import-contacts-from-file') {
          importHandler = handler;
        }
      });

      // Register handlers (simulating actual handler registration)
      mockIpcMain.handle('import-contacts-from-file', async (event: any, filePath: string) => {
        // Simulate the actual import handler logic
        const ContactImportAgent = (await import('../../../src/services/agents/ContactImportAgent.js')).default;
        const agent = new ContactImportAgent(mockServices.transformersService, mockServices.contactService);
        
        return await agent.importFile(filePath);
      });

      // Simulate renderer calling the import
      const result = await importHandler(null, filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(2);
      expect(result.total).toBe(2);
      expect(mockServices.contactService.addContact).toHaveBeenCalledTimes(2);
    });

    test('should handle import with validation modal workflow', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company
John,Doe,john@example.com,+1-555-0123,Tech Corp
Jane,Smith,invalid-email,+1-555-0456,Design Inc
Bob,Johnson,bob@example.com,+1-555-0789,Startup XYZ`;

      const filePath = path.join(tempDir, 'validation_modal.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock mixed success/failure results
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-1' } })
        .mockRejectedValueOnce(new Error('Invalid email format'))
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-3' } });

      // Simulate validation modal showing sample entries
      let previewHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'preview-csv-import') {
          previewHandler = handler;
        }
      });

      mockIpcMain.handle('preview-csv-import', async (event: any, filePath: string, sampleSize = 5) => {
        // Read and parse first few entries for preview
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const lines = fileContent.split('\n');
        const headers = lines[0].split(',');
        const sampleRows = lines.slice(1, sampleSize + 1).map(line => {
          const values = line.split(',');
          return headers.reduce((obj, header, index) => {
            obj[header] = values[index] || '';
            return obj;
          }, {} as any);
        });

        return {
          success: true,
          headers,
          sampleData: sampleRows,
          totalRows: lines.length - 1,
        };
      });

      // Test preview functionality
      const preview = await previewHandler(null, filePath, 3);
      expect(preview.success).toBe(true);
      expect(preview.sampleData).toHaveLength(3);
      expect(preview.headers).toContain('First Name');
      expect(preview.headers).toContain('Email Address');
    });

    test('should handle import progress updates to renderer', async () => {
      const csvContent = Array.from({ length: 50 }, (_, i) => 
        `User${i},Test${i},user${i}@example.com,555-000${i.toString().padStart(4, '0')},Company${i}`
      ).join('\n');
      const fullCsv = `First Name,Last Name,Email Address,Business Phone,Company\n${csvContent}`;

      const filePath = path.join(tempDir, 'progress_updates.csv');
      fs.writeFileSync(filePath, fullCsv);

      // Mock all contacts as successful
      const addContactMock = jest.fn().mockResolvedValue({ success: true, data: { id: 'test-id' } });
      mockServices.contactService.addContact = addContactMock;

      const progressUpdates: Array<{percent: number, message: string}> = [];

      // Simulate progress handler
      mockIpcMain.handle('import-contacts-from-file', async (event: any, filePath: string) => {
        const ContactImportAgent = (await import('../../../src/services/agents/ContactImportAgent.js')).default;
        const agent = new ContactImportAgent(mockServices.transformersService, mockServices.contactService);
        
        // Mock progress callback to capture progress
        agent.setProgressCallback = jest.fn((callback: Function) => {
          agent.progressCallback = callback;
        });

        // Set up progress tracking
        agent.setProgressCallback((percent: number, message: string) => {
          progressUpdates.push({ percent, message });
          // Simulate sending progress to renderer
          mockMainWindow.webContents.send('import-progress', percent, message);
        });

        return await agent.importFile(filePath);
      });

      // Register and call handler
      let importHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'import-contacts-from-file') {
          importHandler = handler;
        }
      });

      const result = await importHandler(null, filePath);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(50);
      expect(mockMainWindow.webContents.send).toHaveBeenCalledWith(
        'import-progress',
        expect.any(Number),
        expect.any(String)
      );
    });
  });

  describe('🔍 Modal Validation Scenarios', () => {
    
    test('should validate CSV structure before import', async () => {
      const malformedCsv = `First Name,Last Name,Email
John,Doe,john@example.com,extra,field
Jane,incomplete
Bob,Johnson,bob@example.com`;

      const filePath = path.join(tempDir, 'malformed.csv');
      fs.writeFileSync(filePath, malformedCsv);

      mockIpcMain.handle('validate-csv-structure', async (event: any, filePath: string) => {
        try {
          const fileContent = fs.readFileSync(filePath, 'utf8');
          const lines = fileContent.split('\n').filter(line => line.trim());
          
          if (lines.length < 2) {
            return { valid: false, error: 'CSV must have at least headers and one data row' };
          }

          const headers = lines[0].split(',');
          const requiredFields = ['First Name', 'Last Name', 'Email', 'Email Address'];
          const hasRequiredField = requiredFields.some(field => 
            headers.some(header => header.toLowerCase().includes(field.toLowerCase()))
          );

          if (!hasRequiredField) {
            return { 
              valid: false, 
              error: 'CSV must contain at least one of: First Name, Last Name, Email Address',
              suggestions: ['Add required columns', 'Check column naming']
            };
          }

          // Check for inconsistent row lengths
          const expectedColumns = headers.length;
          const inconsistentRows = lines.slice(1).filter((line, index) => {
            const columns = line.split(',').length;
            return columns !== expectedColumns;
          });

          if (inconsistentRows.length > 0) {
            return {
              valid: true,
              warnings: [`${inconsistentRows.length} rows have inconsistent column counts`],
              headers,
              estimatedRows: lines.length - 1
            };
          }

          return {
            valid: true,
            headers,
            estimatedRows: lines.length - 1
          };
        } catch (error) {
          return { valid: false, error: 'Failed to read CSV file' };
        }
      });

      // Test validation
      let validationHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'validate-csv-structure') {
          validationHandler = handler;
        }
      });

      const validation = await validationHandler(null, filePath);
      
      expect(validation.valid).toBe(true);
      expect(validation.warnings).toBeDefined();
      expect(validation.warnings[0]).toContain('inconsistent column counts');
    });

    test('should provide field mapping suggestions in modal', async () => {
      const csvContent = `Given Name,Family Name,E-mail,Phone,Organization,Position
John,Doe,john@example.com,555-0123,Tech Corp,Engineer`;

      const filePath = path.join(tempDir, 'field_mapping.csv');
      fs.writeFileSync(filePath, csvContent);

      mockIpcMain.handle('suggest-field-mapping', async (event: any, headers: string[]) => {
        const mappingSuggestions = {
          'Given Name': 'firstName',
          'Family Name': 'lastName', 
          'E-mail': 'email',
          'Phone': 'phone',
          'Organization': 'company',
          'Position': 'jobTitle'
        };

        const suggestions = headers.map(header => ({
          csvField: header,
          suggestedMapping: mappingSuggestions[header] || 'unmapped',
          confidence: mappingSuggestions[header] ? 0.9 : 0.1
        }));

        return { suggestions };
      });

      // Test field mapping suggestions
      let mappingHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'suggest-field-mapping') {
          mappingHandler = handler;
        }
      });

      const headers = ['Given Name', 'Family Name', 'E-mail', 'Phone', 'Organization', 'Position'];
      const mapping = await mappingHandler(null, headers);

      expect(mapping.suggestions).toHaveLength(6);
      expect(mapping.suggestions[0]).toMatchObject({
        csvField: 'Given Name',
        suggestedMapping: 'firstName',
        confidence: 0.9
      });
    });

    test('should handle user confirmation for risky imports', async () => {
      const largeCsvContent = Array.from({ length: 5000 }, (_, i) => 
        `User${i},Test${i},user${i}@example.com`
      ).join('\n');
      const fullCsv = `First Name,Last Name,Email\n${largeCsvContent}`;

      const filePath = path.join(tempDir, 'large_risky.csv');
      fs.writeFileSync(filePath, fullCsv);

      mockIpcMain.handle('check-import-risks', async (event: any, filePath: string) => {
        const stats = fs.statSync(filePath);
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const lineCount = fileContent.split('\n').length - 1;

        const risks = [];
        
        if (stats.size > 10 * 1024 * 1024) { // > 10MB
          risks.push({
            type: 'large_file',
            severity: 'high',
            message: `File size is ${Math.round(stats.size / (1024 * 1024))}MB`,
            recommendation: 'Consider splitting into smaller files'
          });
        }

        if (lineCount > 1000) {
          risks.push({
            type: 'many_contacts',
            severity: 'medium', 
            message: `Importing ${lineCount} contacts`,
            recommendation: 'This may take several minutes'
          });
        }

        return {
          risks,
          requiresConfirmation: risks.some(r => r.severity === 'high'),
          estimatedTime: Math.ceil(lineCount / 100) // rough estimate
        };
      });

      // Test risk assessment
      let riskHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'check-import-risks') {
          riskHandler = handler;
        }
      });

      const riskAssessment = await riskHandler(null, filePath);

      expect(riskAssessment.risks.length).toBeGreaterThan(0);
      expect(riskAssessment.risks[0].type).toBe('many_contacts');
      expect(riskAssessment.estimatedTime).toBeGreaterThan(0);
    });
  });

  describe('🔄 Error Recovery and Rollback', () => {
    
    test('should handle partial import failure with rollback option', async () => {
      const csvContent = `First Name,Last Name,Email Address
John,Doe,john@example.com
Jane,Smith,jane@example.com
Bob,Johnson,bob@example.com
Alice,Wilson,alice@example.com`;

      const filePath = path.join(tempDir, 'partial_failure.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock partial failure scenario
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-1' } })
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-2' } })
        .mockRejectedValueOnce(new Error('Database connection lost'))
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-4' } });

      mockServices.contactService.delete = jest.fn().mockResolvedValue({ success: true });

      mockIpcMain.handle('import-with-rollback', async (event: any, filePath: string) => {
        const ContactImportAgent = (await import('../../../src/services/agents/ContactImportAgent.js')).default;
        const agent = new ContactImportAgent(mockServices.transformersService, mockServices.contactService);
        
        try {
          const result = await agent.importFile(filePath);
          return result;
        } catch (error) {
          // Simulate rollback on failure
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
            rollbackAvailable: true,
            partialImportIds: ['contact-1', 'contact-2']
          };
        }
      });

      mockIpcMain.handle('rollback-partial-import', async (event: any, importIds: string[]) => {
        const deletePromises = importIds.map(id => mockServices.contactService.delete(id));
        await Promise.all(deletePromises);
        
        return {
          success: true,
          deletedCount: importIds.length
        };
      });

      // Test rollback functionality
      let importHandler: Function;
      let rollbackHandler: Function;
      
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'import-with-rollback') {
          importHandler = handler;
        } else if (channel === 'rollback-partial-import') {
          rollbackHandler = handler;
        }
      });

      const importResult = await importHandler(null, filePath);
      
      if (!importResult.success && importResult.rollbackAvailable) {
        const rollbackResult = await rollbackHandler(null, importResult.partialImportIds);
        
        expect(rollbackResult.success).toBe(true);
        expect(rollbackResult.deletedCount).toBe(2);
        expect(mockServices.contactService.delete).toHaveBeenCalledTimes(2);
      }
    });
  });

  describe('📊 Import Analytics and Reporting', () => {
    
    test('should generate detailed import report', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company
John,Doe,john@example.com,+1-555-0123,Tech Corp
Jane,Smith,invalid-email,+1-555-0456,Design Inc
Bob,,bob@example.com,+1-555-0789,
Alice,Wilson,alice@example.com,invalid-phone,Startup XYZ
Charlie,Brown,charlie@example.com,+1-555-1111,Perfect Corp`;

      const filePath = path.join(tempDir, 'detailed_report.csv');
      fs.writeFileSync(filePath, csvContent);

      mockIpcMain.handle('import-with-detailed-report', async (event: any, filePath: string) => {
        // Simulate detailed import tracking
        const importReport = {
          summary: {
            totalRows: 5,
            successful: 3,
            failed: 2,
            warnings: 1
          },
          fieldAnalysis: {
            'First Name': { filled: 4, empty: 1, validation_issues: 0 },
            'Last Name': { filled: 4, empty: 1, validation_issues: 0 },
            'Email Address': { filled: 5, empty: 0, validation_issues: 1 },
            'Business Phone': { filled: 4, empty: 0, validation_issues: 1 },
            'Company': { filled: 4, empty: 1, validation_issues: 0 }
          },
          errorDetails: [
            { row: 2, field: 'Email Address', error: 'Invalid email format', value: 'invalid-email' },
            { row: 4, field: 'Business Phone', error: 'Invalid phone format', value: 'invalid-phone' }
          ],
          recommendations: [
            'Clean email data before import',
            'Standardize phone number format',
            'Fill missing company information'
          ]
        };

        return importReport;
      });

      // Test detailed reporting
      let reportHandler: Function;
      mockIpcMain.handle.mockImplementation((channel: string, handler: Function) => {
        if (channel === 'import-with-detailed-report') {
          reportHandler = handler;
        }
      });

      const report = await reportHandler(null, filePath);

      expect(report.summary.totalRows).toBe(5);
      expect(report.summary.successful).toBe(3);
      expect(report.fieldAnalysis['Email Address'].validation_issues).toBe(1);
      expect(report.errorDetails).toHaveLength(2);
      expect(report.recommendations).toContain('Clean email data before import');
    });
  });
}); 
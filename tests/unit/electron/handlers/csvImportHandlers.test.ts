/**
 * CSV Import Electron IPC Handlers Test Suite
 * Tests all IPC handlers related to CSV import functionality
 * Including file validation, preview, and import execution
 */

import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { IpcMainInvokeEvent } from 'electron';

// Mock dependencies
jest.mock('../../../../src/services/ContactService.js');
jest.mock('../../../../src/services/DatabaseService.js');
jest.mock('../../../../src/utils/logger.js');
jest.mock('electron', () => ({
  dialog: {
    showOpenDialog: jest.fn(),
    showMessageBox: jest.fn(),
    showSaveDialog: jest.fn(),
  },
}));

import { createMockServices } from '../../integration/setup';

describe('CSV Import IPC Handlers', () => {
  let mockServices: any;
  let tempDir: string;
  let mockEvent: IpcMainInvokeEvent;

  beforeEach(() => {
    mockServices = createMockServices();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-ipc-test-'));
    mockEvent = {
      sender: {
        send: jest.fn(),
      },
    } as any;
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    jest.clearAllMocks();
  });

  describe('📂 File Selection and Validation Handlers', () => {
    
    test('should handle CSV file selection dialog', async () => {
      const { dialog } = await import('electron');
      
      // Mock dialog response
      (dialog.showOpenDialog as jest.Mock).mockResolvedValue({
        canceled: false,
        filePaths: [path.join(tempDir, 'selected.csv')],
      });

      // Create test CSV file
      const csvContent = `First Name,Last Name,Email Address
John,Doe,john@example.com`;
      const filePath = path.join(tempDir, 'selected.csv');
      fs.writeFileSync(filePath, csvContent);

      // Import and test the actual handler
      const { handleSelectCsvFile } = await import('../../../../src/electron/handlers/importHandlers');
      
      const result = await handleSelectCsvFile(mockEvent);

      expect(result.success).toBe(true);
      expect(result.filePath).toBe(filePath);
      expect(dialog.showOpenDialog).toHaveBeenCalledWith({
        title: 'Select CSV file to import',
        filters: [
          { name: 'CSV Files', extensions: ['csv'] },
          { name: 'All Files', extensions: ['*'] },
        ],
        properties: ['openFile'],
      });
    });

    test('should validate CSV file structure and encoding', async () => {
      const testCases = [
        {
          name: 'valid UTF-8 CSV',
          content: `First Name,Last Name,Email Address\nJohn,Doe,john@example.com`,
          expectedValid: true,
        },
        {
          name: 'CSV with international characters',
          content: `First Name,Last Name,Email Address\nJosé,García,jose@example.com`,
          expectedValid: true,
        },
        {
          name: 'CSV with BOM',
          content: '\ufeffFirst Name,Last Name,Email Address\nJohn,Doe,john@example.com',
          expectedValid: true,
        },
        {
          name: 'empty file',
          content: '',
          expectedValid: false,
        },
        {
          name: 'headers only',
          content: 'First Name,Last Name,Email Address',
          expectedValid: false,
        },
        {
          name: 'missing required columns',
          content: 'Random,Columns,Here\nValue1,Value2,Value3',
          expectedValid: false,
        },
      ];

      const { handleValidateCsvFile } = await import('../../../../src/electron/handlers/importHandlers');

      for (const testCase of testCases) {
        const filePath = path.join(tempDir, `${testCase.name.replace(/\s+/g, '_')}.csv`);
        fs.writeFileSync(filePath, testCase.content, 'utf8');

        const result = await handleValidateCsvFile(mockEvent, filePath);

        expect(result.valid).toBe(testCase.expectedValid);
        
        if (testCase.expectedValid) {
          expect(result.headers).toBeDefined();
          expect(result.estimatedRows).toBeGreaterThanOrEqual(0);
        } else {
          expect(result.error).toBeDefined();
        }
      }
    });

    test('should detect CSV encoding issues', async () => {
      // Create CSV with different encodings
      const latinContent = 'First Name,Last Name,Email\nJosé,García,jose@example.com';
      
      // Write in different encodings
      const utf8Path = path.join(tempDir, 'utf8.csv');
      const latin1Path = path.join(tempDir, 'latin1.csv');
      
      fs.writeFileSync(utf8Path, latinContent, 'utf8');
      fs.writeFileSync(latin1Path, Buffer.from(latinContent, 'latin1'));

      const { handleDetectCsvEncoding } = await import('../../../../src/electron/handlers/importHandlers');

      const utf8Result = await handleDetectCsvEncoding(mockEvent, utf8Path);
      expect(utf8Result.encoding).toBe('utf8');
      expect(utf8Result.confidence).toBeGreaterThan(0.8);

      const latin1Result = await handleDetectCsvEncoding(mockEvent, latin1Path);
      expect(latin1Result.encoding).toBe('latin1');
    });
  });

  describe('👀 CSV Preview and Analysis Handlers', () => {
    
    test('should generate CSV preview with sample data', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company,Job Title,Notes
John,Doe,john.doe@example.com,+1-555-0123,Tech Corp,Software Engineer,Met at conference
Jane,Smith,jane.smith@company.com,+1-555-0456,Design Inc,UI Designer,Potential client
Bob,Johnson,bob@startup.io,+1-555-0789,StartupXYZ,CEO,Investor meeting
Alice,Wilson,alice@consulting.com,+1-555-1111,Consulting LLC,Consultant,LinkedIn connection
Charlie,Brown,charlie@firm.com,+1-555-2222,Law Firm,Partner,Referred by colleague`;

      const filePath = path.join(tempDir, 'preview_test.csv');
      fs.writeFileSync(filePath, csvContent);

      const { handlePreviewCsvFile } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handlePreviewCsvFile(mockEvent, filePath, 3);

      expect(result.success).toBe(true);
      expect(result.headers).toEqual([
        'First Name', 'Last Name', 'Email Address', 'Business Phone', 
        'Company', 'Job Title', 'Notes'
      ]);
      expect(result.sampleData).toHaveLength(3);
      expect(result.totalRows).toBe(5);
      expect(result.sampleData[0]).toMatchObject({
        'First Name': 'John',
        'Last Name': 'Doe',
        'Email Address': 'john.doe@example.com',
        'Company': 'Tech Corp',
      });
    });

    test('should analyze CSV data quality', async () => {
      const csvContent = `First Name,Last Name,Email Address,Business Phone,Company
John,Doe,john@example.com,555-123-4567,Tech Corp
Jane,,jane@company.com,,Design Inc
Bob,Johnson,invalid-email,555.123.4567,
Alice,Wilson,alice@consulting.com,+1-555-1111,Consulting LLC
,,,,`;

      const filePath = path.join(tempDir, 'quality_analysis.csv');
      fs.writeFileSync(filePath, csvContent);

      const { handleAnalyzeCsvQuality } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleAnalyzeCsvQuality(mockEvent, filePath);

      expect(result.totalRows).toBe(5);
      expect(result.analysis.completeness).toBeDefined();
      expect(result.analysis.validation).toBeDefined();
      
      // Check field-level analysis
      expect(result.analysis.fields['First Name'].emptyCount).toBe(1);
      expect(result.analysis.fields['Email Address'].validationIssues).toBeGreaterThan(0);
      expect(result.analysis.fields['Business Phone'].formatVariations).toBeGreaterThan(1);

      expect(result.recommendations).toContain('Clean email data before import');
      expect(result.estimatedSuccessRate).toBeLessThan(1.0);
    });

    test('should suggest field mappings for various CSV formats', async () => {
      const testMappings = [
        {
          headers: ['First Name', 'Last Name', 'Email Address', 'Business Phone', 'Company'],
          expectedMappings: {
            'First Name': 'firstName',
            'Last Name': 'lastName',
            'Email Address': 'email',
            'Business Phone': 'phone',
            'Company': 'company',
          },
        },
        {
          headers: ['Given Name', 'Family Name', 'E-mail', 'Mobile', 'Organization'],
          expectedMappings: {
            'Given Name': 'firstName',
            'Family Name': 'lastName',
            'E-mail': 'email',
            'Mobile': 'phone',
            'Organization': 'company',
          },
        },
        {
          headers: ['Name', 'Surname', 'Email', 'Tel', 'Employer'],
          expectedMappings: {
            'Name': 'firstName',
            'Surname': 'lastName',
            'Email': 'email',
            'Tel': 'phone',
            'Employer': 'company',
          },
        },
        {
          headers: ['Contact Name', 'Email', 'Phone Number', 'Company Name', 'Random Field'],
          expectedMappings: {
            'Contact Name': 'fullName',
            'Email': 'email',
            'Phone Number': 'phone',
            'Company Name': 'company',
            'Random Field': 'unmapped',
          },
        },
      ];

      const { handleSuggestFieldMapping } = await import('../../../../src/electron/handlers/importHandlers');

      for (const testCase of testMappings) {
        const result = await handleSuggestFieldMapping(mockEvent, testCase.headers);

        expect(result.success).toBe(true);
        expect(result.mappings).toHaveLength(testCase.headers.length);

        testCase.headers.forEach((header, index) => {
          const mapping = result.mappings[index];
          expect(mapping.csvField).toBe(header);
          expect(mapping.suggestedField).toBe(testCase.expectedMappings[header]);
          
          if (testCase.expectedMappings[header] !== 'unmapped') {
            expect(mapping.confidence).toBeGreaterThan(0.5);
          }
        });
      }
    });
  });

  describe('⚡ Import Execution Handlers', () => {
    
    test('should execute CSV import with progress tracking', async () => {
      const csvContent = Array.from({ length: 10 }, (_, i) => 
        `User${i},Test${i},user${i}@example.com,555-000${i},Company${i}`
      ).join('\n');
      const fullCsv = `First Name,Last Name,Email Address,Business Phone,Company\n${csvContent}`;

      const filePath = path.join(tempDir, 'import_execution.csv');
      fs.writeFileSync(filePath, fullCsv);

      // Mock successful contacts
      mockServices.contactService.addContact = jest.fn()
        .mockResolvedValue({ success: true, data: { id: 'test-id' } });

      const { handleExecuteImport } = await import('../../../../src/electron/handlers/importHandlers');

      const progressUpdates: Array<{percent: number, message: string}> = [];
      
      // Mock event sender to capture progress
      mockEvent.sender.send = jest.fn((channel: string, ...args: any[]) => {
        if (channel === 'import-progress') {
          progressUpdates.push({ percent: args[0], message: args[1] });
        }
      });

      const result = await handleExecuteImport(mockEvent, filePath, {
        'First Name': 'firstName',
        'Last Name': 'lastName',
        'Email Address': 'email',
        'Business Phone': 'phone',
        'Company': 'company',
      });

      expect(result.success).toBe(true);
      expect(result.imported).toBe(10);
      expect(result.failed).toBe(0);
      expect(result.total).toBe(10);

      // Verify progress was sent
      expect(mockEvent.sender.send).toHaveBeenCalledWith(
        'import-progress',
        expect.any(Number),
        expect.any(String)
      );
      
      expect(progressUpdates.length).toBeGreaterThan(0);
      expect(progressUpdates[progressUpdates.length - 1].percent).toBe(100);
    });

    test('should handle import with custom field mapping', async () => {
      const csvContent = `Full Name,Electronic Mail,Telephone,Organization,Position,Commentary
John Doe,john@example.com,555-123-4567,Tech Corp,Engineer,Great developer
Jane Smith,jane@company.com,555-456-7890,Design Inc,Designer,Creative talent`;

      const filePath = path.join(tempDir, 'custom_mapping.csv');
      fs.writeFileSync(filePath, csvContent);

      mockServices.contactService.addContact = jest.fn()
        .mockResolvedValue({ success: true, data: { id: 'test-id' } });

      const { handleExecuteImport } = await import('../../../../src/electron/handlers/importHandlers');

      const customMapping = {
        'Full Name': 'fullName',
        'Electronic Mail': 'email',
        'Telephone': 'phone',
        'Organization': 'company',
        'Position': 'jobTitle',
        'Commentary': 'notes',
      };

      const result = await handleExecuteImport(mockEvent, filePath, customMapping);

      expect(result.success).toBe(true);
      expect(result.imported).toBe(2);

      // Verify mapping was applied correctly
      const contactCalls = mockServices.contactService.addContact.mock.calls;
      expect(contactCalls[0][0]).toMatchObject({
        fullName: 'John Doe',
        email: 'john@example.com',
        phone: '555-123-4567',
        company: 'Tech Corp',
        jobTitle: 'Engineer',
        notes: 'Great developer',
      });
    });

    test('should handle import errors and generate detailed report', async () => {
      const csvContent = `First Name,Last Name,Email Address,Company
John,Doe,john@example.com,Good Corp
Jane,Smith,invalid-email,Bad Corp
Bob,Johnson,,No Email Corp
Alice,Wilson,alice@example.com,Another Corp`;

      const filePath = path.join(tempDir, 'error_handling.csv');
      fs.writeFileSync(filePath, csvContent);

      // Mock mixed success/failure
      mockServices.contactService.addContact
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-1' } })
        .mockRejectedValueOnce(new Error('Invalid email format'))
        .mockRejectedValueOnce(new Error('Email is required'))
        .mockResolvedValueOnce({ success: true, data: { id: 'contact-4' } });

      const { handleExecuteImport } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleExecuteImport(mockEvent, filePath, {
        'First Name': 'firstName',
        'Last Name': 'lastName',
        'Email Address': 'email',
        'Company': 'company',
      });

      expect(result.success).toBe(true); // Partial success
      expect(result.imported).toBe(2);
      expect(result.failed).toBe(2);
      expect(result.total).toBe(4);

      expect(result.errorReport).toBeDefined();
      expect(result.errorReport.errors).toHaveLength(2);
      expect(result.errorReport.errors[0]).toMatchObject({
        row: 2,
        data: { firstName: 'Jane', lastName: 'Smith', email: 'invalid-email', company: 'Bad Corp' },
        error: 'Invalid email format',
      });
    });

    test('should support import cancellation', async () => {
      const largeCsvContent = Array.from({ length: 1000 }, (_, i) => 
        `User${i},Test${i},user${i}@example.com,Company${i}`
      ).join('\n');
      const fullCsv = `First Name,Last Name,Email Address,Company\n${largeCsvContent}`;

      const filePath = path.join(tempDir, 'cancellation_test.csv');
      fs.writeFileSync(filePath, fullCsv);

      mockServices.contactService.addContact = jest.fn()
        .mockImplementation(() => new Promise(resolve => 
          setTimeout(() => resolve({ success: true, data: { id: 'test-id' } }), 10)
        ));

      const { handleExecuteImport, handleCancelImport } = await import('../../../../src/electron/handlers/importHandlers');

      // Start import
      const importPromise = handleExecuteImport(mockEvent, filePath, {
        'First Name': 'firstName',
        'Last Name': 'lastName',
        'Email Address': 'email',
        'Company': 'company',
      });

      // Cancel after short delay
      setTimeout(() => {
        handleCancelImport(mockEvent);
      }, 50);

      const result = await importPromise;

      expect(result.success).toBe(false);
      expect(result.canceled).toBe(true);
      expect(result.imported).toBeLessThan(1000);
    });
  });

  describe('🔄 Import Rollback and Recovery Handlers', () => {
    
    test('should support import rollback after partial failure', async () => {
      const importIds = ['contact-1', 'contact-2', 'contact-3'];
      
      mockServices.contactService.delete = jest.fn()
        .mockResolvedValue({ success: true });

      const { handleRollbackImport } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleRollbackImport(mockEvent, importIds);

      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(3);
      expect(mockServices.contactService.delete).toHaveBeenCalledTimes(3);
    });

    test('should generate import summary and statistics', async () => {
      const importData = {
        total: 100,
        imported: 85,
        failed: 15,
        startTime: Date.now() - 30000, // 30 seconds ago
        endTime: Date.now(),
        fieldMappings: {
          'First Name': 'firstName',
          'Email Address': 'email',
        },
        errorTypes: {
          'Invalid email': 10,
          'Missing required field': 5,
        },
      };

      const { handleGenerateImportSummary } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleGenerateImportSummary(mockEvent, importData);

      expect(result.summary).toBeDefined();
      expect(result.summary.successRate).toBeCloseTo(0.85);
      expect(result.summary.duration).toBeCloseTo(30000, -3); // Within 1 second
      expect(result.summary.mostCommonErrors).toEqual([
        { type: 'Invalid email', count: 10 },
        { type: 'Missing required field', count: 5 },
      ]);
      expect(result.recommendations).toContain('Validate email formats before import');
    });
  });

  describe('📊 Export and Template Handlers', () => {
    
    test('should generate CSV template with proper headers', async () => {
      const { handleGenerateCsvTemplate } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleGenerateCsvTemplate(mockEvent, 'outlook');

      expect(result.success).toBe(true);
      expect(result.headers).toContain('First Name');
      expect(result.headers).toContain('Last Name');
      expect(result.headers).toContain('Email Address');
      expect(result.headers).toContain('Business Phone');
      expect(result.headers).toContain('Company');
      expect(result.csvContent).toMatch(/First Name,Last Name,Email Address/);
      expect(result.sampleData).toBeDefined();
    });

    test('should export contacts to CSV format', async () => {
      const contacts = [
        {
          id: '1',
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
          phone: '555-123-4567',
          company: 'Tech Corp',
        },
        {
          id: '2',
          firstName: 'Jane',
          lastName: 'Smith',
          email: 'jane@example.com',
          phone: '555-456-7890',
          company: 'Design Inc',
        },
      ];

      mockServices.contactService.getAllContacts = jest.fn()
        .mockResolvedValue(contacts);

      const { handleExportContactsToCsv } = await import('../../../../src/electron/handlers/importHandlers');

      const result = await handleExportContactsToCsv(mockEvent, {
        format: 'outlook',
        includeHeaders: true,
      });

      expect(result.success).toBe(true);
      expect(result.csvContent).toContain('First Name,Last Name,Email Address');
      expect(result.csvContent).toContain('John,Doe,john@example.com');
      expect(result.csvContent).toContain('Jane,Smith,jane@example.com');
      expect(result.recordCount).toBe(2);
    });
  });
}); 
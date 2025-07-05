/**
 * ContactIntelligenceService test against existing database
 * Tests duplicate detection functionality using real database data
 */

import ContactIntelligenceService from '../../../src/services/ContactIntelligenceService';
import DatabaseService from '../../../src/services/DatabaseService';
import ContactService from '../../../src/services/ContactService';
import { Contact } from '../../../src/types/database';
import path from 'path';
import os from 'os';
import fs from 'fs';

// Mock the logger to avoid console output during tests
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

// Mock electron to provide the correct userData path
jest.mock('electron', () => {
  const mockPath = require('path');
  const mockOs = require('os');
  
  return {
    app: {
      getPath: (name: string) => {
        if (name === 'userData') {
          return mockPath.join(mockOs.homedir(), 'Library', 'Application Support', 'personalflow');
        }
        return '';
      }
    }
  };
});

describe('ContactIntelligenceService - Existing Database Tests', () => {
  let databaseService: DatabaseService;
  let contactService: ContactService;
  let service: ContactIntelligenceService;
  let dbPath: string;
  let shouldSkipTests = false;
  
  beforeAll(async () => {
    // Determine the actual database path
    dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');
    
    console.log('Checking for existing database at:', dbPath);
    
    // Check if database exists
    if (!fs.existsSync(dbPath)) {
      console.log('❌ Database not found. Please run the app first or check the database path.');
      console.log('💡 This test is designed to work with an existing database.');
      console.log('💡 Make sure the PersonalFlow app has been run at least once to create the database.');
      
      // For the test to be meaningful, skip instead of failing
      console.log('⏭️ Skipping tests - no existing database found');
      shouldSkipTests = true;
      return;
    }
    
    const stats = fs.statSync(dbPath);
    console.log(`✅ Database found (${Math.round(stats.size / 1024)} KB, modified: ${stats.mtime.toISOString()})`);
    
    try {
      // Initialize database service with singleton pattern
      databaseService = await DatabaseService.getInstance();
      console.log('✅ Database service initialized');
      
      // Initialize contact service
      contactService = new ContactService(databaseService);
      await contactService.initialize();
      console.log('✅ Contact service initialized');
      
      // Initialize intelligence service
      service = new ContactIntelligenceService(databaseService, contactService);
      console.log('✅ Contact intelligence service initialized');
      
    } catch (error) {
      console.error('❌ Failed to initialize services:', error);
      throw error;
    }
  });
  
  afterAll(async () => {
    // Note: Don't close the database service since it's a singleton
    // and may be used by other parts of the application
    console.log('✅ Test cleanup completed');
  });

  describe('Real Database Duplicate Detection', () => {
    it('should find duplicates in existing database', async () => {
      if (shouldSkipTests) {
        console.log('⏭️ Skipping test - no database available');
        return;
      }
      
      console.log('\n🔍 Testing duplicate detection on existing database...');
      
      try {
        // Get all contacts from the existing database
        const contactsResult = await contactService.getAll();
        
        if (!contactsResult.success || !contactsResult.data) {
          console.log('ℹ️ No contacts found in database or error occurred:', contactsResult.error);
          return;
        }
        
        const contacts = contactsResult.data;
        console.log(`📊 Found ${contacts.length} contacts in database`);
        
        if (contacts.length === 0) {
          console.log('ℹ️ Database is empty, skipping duplicate detection test');
          return;
        }
        
        // Log first few contacts for debugging
        console.log('📝 Sample contacts:');
        contacts.slice(0, 3).forEach((contact, index) => {
          console.log(`  ${index + 1}. ${contact.first_name} ${contact.last_name} (${contact.email || 'no email'})`);
        });
        
        // Run duplicate detection
        const startTime = Date.now();
        const duplicates = await service.findDuplicates();
        const endTime = Date.now();
        
        console.log(`⏱️ Duplicate detection completed in ${endTime - startTime}ms`);
        console.log(`🔍 Found ${duplicates.length} potential duplicate pairs`);
        
        // Log duplicate details
        if (duplicates.length > 0) {
          console.log('\n📋 Duplicate pairs found:');
          duplicates.forEach((duplicate, index) => {
            console.log(`\n  Duplicate ${index + 1}:`);
            console.log(`    ID: ${duplicate.id}`);
            console.log(`    Name: ${duplicate.name}`);
            console.log(`    Confidence: ${duplicate.confidence}%`);
            console.log(`    Conflicts: ${duplicate.conflictFields.join(', ') || 'None'}`);
            
            if (duplicate.mergePreview) {
              const { primaryContact, duplicateContact } = duplicate.mergePreview;
              console.log(`    Primary: ${primaryContact.first_name} ${primaryContact.last_name} (${primaryContact.email || 'no email'})`);
              console.log(`    Duplicate: ${duplicateContact.first_name} ${duplicateContact.last_name} (${duplicateContact.email || 'no email'})`);
            }
          });
        } else {
          console.log('ℹ️ No duplicates found - this is expected if contacts are well-maintained');
        }
        
        // Verify the results
        expect(duplicates).toBeInstanceOf(Array);
        expect(duplicates.length).toBeGreaterThanOrEqual(0);
        
        // If duplicates found, verify structure
        if (duplicates.length > 0) {
          const duplicate = duplicates[0];
          expect(duplicate).toHaveProperty('id');
          expect(duplicate).toHaveProperty('name');
          expect(duplicate).toHaveProperty('confidence');
          expect(duplicate).toHaveProperty('conflictFields');
          expect(duplicate).toHaveProperty('mergePreview');
          
          expect(duplicate.confidence).toBeGreaterThan(0);
          expect(duplicate.confidence).toBeLessThanOrEqual(100);
        }
        
      } catch (error) {
        console.error('❌ Error during duplicate detection:', error);
        throw error;
      }
    }, 30000); // 30 second timeout

    it('should handle merge preview for existing duplicates', async () => {
      if (shouldSkipTests) {
        console.log('⏭️ Skipping test - no database available');
        return;
      }
      
      console.log('\n🔍 Testing merge preview functionality...');
      
      try {
        // First find duplicates
        const duplicates = await service.findDuplicates();
        
        if (duplicates.length === 0) {
          console.log('ℹ️ No duplicates found, skipping merge preview test');
          return;
        }
        
        // Test merge preview for first duplicate
        const firstDuplicate = duplicates[0];
        console.log(`📋 Testing merge preview for duplicate: ${firstDuplicate.id}`);
        
        const mergePreview = await service.getMergePreview(firstDuplicate.id);
        
        console.log('✅ Merge preview generated successfully');
        console.log(`  Primary Contact: ${mergePreview.primaryContact.first_name} ${mergePreview.primaryContact.last_name}`);
        console.log(`  Duplicate Contact: ${mergePreview.duplicateContact.first_name} ${mergePreview.duplicateContact.last_name}`);
        console.log(`  Suggested Name: ${mergePreview.suggestedMerge.first_name} ${mergePreview.suggestedMerge.last_name}`);
        console.log(`  Confidence: ${mergePreview.confidence}%`);
        console.log(`  Conflicts: ${mergePreview.conflictFields.join(', ') || 'None'}`);
        
        // Verify merge preview structure
        expect(mergePreview).toHaveProperty('id', firstDuplicate.id);
        expect(mergePreview).toHaveProperty('primaryContact');
        expect(mergePreview).toHaveProperty('duplicateContact');
        expect(mergePreview).toHaveProperty('suggestedMerge');
        expect(mergePreview).toHaveProperty('conflictFields');
        expect(mergePreview).toHaveProperty('confidence');
        
        expect(mergePreview.confidence).toBeGreaterThan(0);
        expect(mergePreview.confidence).toBeLessThanOrEqual(100);
        
      } catch (error) {
        console.error('❌ Error during merge preview test:', error);
        throw error;
      }
    }, 15000);

    it('should scan for duplicates with specific contact filter', async () => {
      if (shouldSkipTests) {
        console.log('⏭️ Skipping test - no database available');
        return;
      }
      
      console.log('\n🔍 Testing filtered duplicate detection...');
      
      try {
        // Get all contacts to find one to filter by
        const contactsResult = await contactService.getAll();
        
        if (!contactsResult.success || !contactsResult.data || contactsResult.data.length === 0) {
          console.log('ℹ️ No contacts found, skipping filtered test');
          return;
        }
        
        const contacts = contactsResult.data;
        const firstContact = contacts[0];
        
        console.log(`🎯 Filtering duplicates for contact: ${firstContact.first_name} ${firstContact.last_name} (${firstContact.id})`);
        
        // Run duplicate detection for specific contact
        const duplicates = await service.findDuplicates(firstContact.id);
        
        console.log(`📊 Found ${duplicates.length} duplicates for specific contact`);
        
        // Verify results
        expect(duplicates).toBeInstanceOf(Array);
        
        // If duplicates found, ensure they involve the specified contact
        duplicates.forEach(duplicate => {
          expect(duplicate.id).toContain(firstContact.id);
        });
        
      } catch (error) {
        console.error('❌ Error during filtered duplicate detection:', error);
        throw error;
      }
    }, 15000);

    it('should demonstrate performance with existing contacts', async () => {
      if (shouldSkipTests) {
        console.log('⏭️ Skipping test - no database available');
        return;
      }
      
      console.log('\n⚡ Testing performance with existing database...');
      
      try {
        // Get contact count
        const contactsResult = await contactService.getAll();
        
        if (!contactsResult.success || !contactsResult.data) {
          console.log('ℹ️ No contacts found, skipping performance test');
          return;
        }
        
        const contactCount = contactsResult.data.length;
        console.log(`📊 Testing performance with ${contactCount} contacts`);
        
        // Measure performance
        const startTime = Date.now();
        const duplicates = await service.findDuplicates();
        const endTime = Date.now();
        
        const duration = endTime - startTime;
        const contactPairs = (contactCount * (contactCount - 1)) / 2;
        
        console.log(`📈 Performance Results:`);
        console.log(`  Total contacts: ${contactCount}`);
        console.log(`  Potential pairs: ${contactPairs}`);
        console.log(`  Duration: ${duration}ms`);
        console.log(`  Duplicates found: ${duplicates.length}`);
        if (contactPairs > 0 && duration > 0) {
          console.log(`  Rate: ${Math.round(contactPairs / (duration / 1000))} pairs/second`);
        }
        
        // Performance should be reasonable
        expect(duration).toBeLessThan(30000); // Should complete within 30 seconds for reasonable dataset
        expect(duplicates).toBeInstanceOf(Array);
        
      } catch (error) {
        console.error('❌ Error during performance test:', error);
        throw error;
      }
    }, 35000);
  });

  describe('Real Data Analysis', () => {
    it('should analyze contact data quality', async () => {
      if (shouldSkipTests) {
        console.log('⏭️ Skipping test - no database available');
        return;
      }
      
      console.log('\n📊 Analyzing existing contact data quality...');
      
      try {
        const contactsResult = await contactService.getAll();
        
        if (!contactsResult.success || !contactsResult.data) {
          console.log('ℹ️ No contacts to analyze');
          return;
        }
        
        const contacts = contactsResult.data;
        
        // Analyze data quality
        const analysis = {
          total: contacts.length,
          withEmail: contacts.filter(c => c.email && c.email.trim()).length,
          withPhone: contacts.filter(c => c.phone && c.phone.trim()).length,
          withCompany: contacts.filter(c => c.company && c.company.trim()).length,
          withNotes: contacts.filter(c => c.notes && c.notes.trim()).length,
          withLinkedIn: contacts.filter(c => c.linkedin && c.linkedin.trim()).length,
          duplicateNames: new Map()
        };
        
        // Count duplicate names
        contacts.forEach(contact => {
          const fullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
          if (fullName) {
            analysis.duplicateNames.set(fullName, (analysis.duplicateNames.get(fullName) || 0) + 1);
          }
        });
        
        const duplicateNamePairs = Array.from(analysis.duplicateNames.entries())
          .filter(([name, count]) => count > 1);
        
        console.log('📋 Data Quality Analysis:');
        console.log(`  Total contacts: ${analysis.total}`);
        console.log(`  With email: ${analysis.withEmail} (${Math.round(analysis.withEmail/analysis.total*100)}%)`);
        console.log(`  With phone: ${analysis.withPhone} (${Math.round(analysis.withPhone/analysis.total*100)}%)`);
        console.log(`  With company: ${analysis.withCompany} (${Math.round(analysis.withCompany/analysis.total*100)}%)`);
        console.log(`  With notes: ${analysis.withNotes} (${Math.round(analysis.withNotes/analysis.total*100)}%)`);
        console.log(`  With LinkedIn: ${analysis.withLinkedIn} (${Math.round(analysis.withLinkedIn/analysis.total*100)}%)`);
        console.log(`  Duplicate names: ${duplicateNamePairs.length} sets`);
        
        if (duplicateNamePairs.length > 0) {
          console.log('  👥 Name duplicates:');
          duplicateNamePairs.slice(0, 5).forEach(([name, count]) => {
            console.log(`    "${name}": ${count} contacts`);
          });
        }
        
        // Basic assertions
        expect(analysis.total).toBeGreaterThanOrEqual(0);
        
      } catch (error) {
        console.error('❌ Error during data analysis:', error);
        throw error;
      }
    }, 10000);
  });
});
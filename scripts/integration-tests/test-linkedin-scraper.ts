// scripts/test-linkedin-scraper.ts
import { app } from 'electron';
import path from 'path';
import fs from 'fs';
import LinkedInScraperService from '../src/services/linkedin/LinkedInScraperService';
import SettingsService from '../src/services/SettingsService';
import { logger } from '../src/utils/logger';

// Ensure the app is ready before accessing app paths
async function ensureAppReady() {
  if (!app.isReady()) {
    return new Promise<void>((resolve) => {
      app.on('ready', () => {
        resolve();
      });
    });
  }
}

// Validate LinkedIn credentials
async function validateCredentials(email: string, password: string): Promise<boolean> {
  if (!email || !email.includes('@') || !password || password.length < 6) {
    return false;
  }
  return true;
}

// Main test function
async function testLinkedInScraper() {
  try {
    // Ensure the app is ready
    await ensureAppReady();
    
    // Create a temporary settings service for testing
    const settingsService = new SettingsService();
    await settingsService.initialize();
    
    // Create the LinkedIn scraper service
    const linkedInScraperService = new LinkedInScraperService(settingsService);
    await linkedInScraperService.initialize();
    
    // Check if we have LinkedIn credentials
    const settings = await settingsService.getAll();
    let hasCredentials = !!settings.linkedinCredentials;
    
    if (!hasCredentials) {
      // Prompt for LinkedIn credentials
      console.log('LinkedIn credentials not found. Please enter your credentials:');
      
      // In a real script, you'd use something like readline or inquirer
      // For this example, we'll use environment variables or hardcoded test values
      const email = process.env.LINKEDIN_EMAIL || 'test@example.com';
      const password = process.env.LINKEDIN_PASSWORD || 'password123';
      
      const isValid = await validateCredentials(email, password);
      if (!isValid) {
        throw new Error('Invalid LinkedIn credentials. Please set LINKEDIN_EMAIL and LINKEDIN_PASSWORD environment variables.');
      }
      
      // Set credentials
      const success = await linkedInScraperService.setCredentials(email, password);
      
      if (!success) {
        throw new Error('Failed to log in to LinkedIn with the provided credentials');
      }
      
      console.log('Successfully logged in to LinkedIn');
    } else {
      // Test login with existing credentials
      const isLoggedIn = await linkedInScraperService.login();
      
      if (!isLoggedIn) {
        throw new Error('Failed to log in to LinkedIn with existing credentials');
      }
      
      console.log('Successfully logged in to LinkedIn with existing credentials');
    }
    
    // Test profile scraping with a search query
    const testQuery = 'John Doe Software Engineer'; // Replace with your test query
    console.log(`Testing profile search for: "${testQuery}"`);
    
    const profile = await linkedInScraperService.scrapeProfile(testQuery);
    
    if (!profile) {
      throw new Error('Failed to find a LinkedIn profile for the test query');
    }
    
    console.log('Successfully found and scraped a LinkedIn profile:');
    console.log('---------------------------------------------------');
    console.log(`Name: ${profile.firstName} ${profile.lastName}`);
    console.log(`Headline: ${profile.headline}`);
    console.log(`Company: ${profile.company?.name}`);
    console.log(`Location: ${profile.location?.name}`);
    console.log(`Profile URL: ${profile.profileUrl}`);
    console.log('---------------------------------------------------');
    
    // Save the profile to a test file
    const testOutputDir = path.join(app.getPath('userData'), 'test-output');
    if (!fs.existsSync(testOutputDir)) {
      fs.mkdirSync(testOutputDir, { recursive: true });
    }
    
    const outputPath = path.join(testOutputDir, 'linkedin-test-profile.json');
    fs.writeFileSync(outputPath, JSON.stringify(profile, null, 2), 'utf8');
    console.log(`Test profile saved to: ${outputPath}`);
    
    // Test successful
    console.log('LinkedIn scraper test completed successfully');
    
    // Cleanup
    await linkedInScraperService.shutdown();
    process.exit(0);
  } catch (error) {
    console.error('LinkedIn scraper test failed:', error);
    process.exit(1);
  }
}

// Run the test
testLinkedInScraper();
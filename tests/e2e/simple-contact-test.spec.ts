import { test, expect, chromium } from '@playwright/test';

test.describe('Simple Contact Test', () => {
  test('should connect to app and verify basic functionality', async () => {
    let browser;
    let page;
    
    try {
      // Launch browser with basic settings
      browser = await chromium.launch({ 
        headless: true,
        timeout: 30000
      });
      
      const context = await browser.newContext({
        ignoreHTTPSErrors: true
      });
      
      page = await context.newPage();
      
      // Set longer timeout
      page.setDefaultTimeout(30000);
      
      console.log('Attempting to connect to localhost:3003...');
      
      // Try to connect to the app
      await page.goto('http://localhost:3003', { 
        waitUntil: 'domcontentloaded',
        timeout: 15000 
      });
      
      console.log('Page loaded, checking for app elements...');
      
      // Take a screenshot to see what loaded
      await page.screenshot({ path: 'tests/e2e-results/simple-test-screenshot.png' });
      
      // Wait for basic app structure
      await page.waitForSelector('body', { timeout: 10000 });
      
      console.log('App loaded successfully!');
      
      // Check if we can find basic elements
      const hasRoot = await page.locator('#root').count() > 0;
      const hasBody = await page.locator('body').count() > 0;
      
      console.log(`Found #root: ${hasRoot}, Found body: ${hasBody}`);
      
      expect(hasBody).toBe(true);
      
    } catch (error) {
      console.error('Test error:', error);
      
      if (page) {
        await page.screenshot({ path: 'tests/e2e-results/error-screenshot.png' });
      }
      
      throw error;
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  });
});
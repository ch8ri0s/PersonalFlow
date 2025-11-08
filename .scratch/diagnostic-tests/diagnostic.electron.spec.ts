import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('diagnostic - check sidebar elements', async () => {
  const electronApp = await electron.launch({
    args: [path.join(__dirname, '../../dist-electron/main/index.cjs')],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      TESTING: 'true',
      DISABLE_AI_SERVICES: 'true',
      DISABLE_KNOWLEDGE_GRAPH: 'true',
    },
    timeout: 60000,
  });

  const window = await electronApp.firstWindow();
  await window.waitForLoadState('domcontentloaded');
  
  // Wait for React to mount
  console.log('Waiting for sidebar to be visible...');
  await window.locator('[data-testid="sidebar"]').waitFor({ timeout: 15000 });
  
  // Take a screenshot for debugging
  await window.screenshot({ path: 'sidebar-diagnostic.png' });
  
  // Check what's in the sidebar
  const sidebar = window.locator('[data-testid="sidebar"]');
  console.log('Sidebar found!');
  
  // Get all text content in the sidebar
  const sidebarText = await sidebar.textContent();
  console.log('Sidebar text content:', sidebarText);
  
  // Check for specific navigation items
  const dashboardLink = window.locator('text=Dashboard');
  const contactsLink = window.locator('text=Contacts');
  const organizationsLink = window.locator('text=Organizations');
  
  console.log('Checking for Dashboard link...');
  const hasDashboard = await dashboardLink.count();
  console.log('Dashboard links found:', hasDashboard);
  
  console.log('Checking for Contacts link...');
  const hasContacts = await contactsLink.count();
  console.log('Contacts links found:', hasContacts);
  
  console.log('Checking for Organizations link...');
  const hasOrganizations = await organizationsLink.count();
  console.log('Organizations links found:', hasOrganizations);
  
  // Check for navigation elements more broadly
  console.log('Checking for all navigation links...');
  const allLinks = window.locator('a');
  const linkCount = await allLinks.count();
  console.log('Total links found:', linkCount);
  
  for (let i = 0; i < Math.min(linkCount, 10); i++) {
    const linkText = await allLinks.nth(i).textContent();
    const linkHref = await allLinks.nth(i).getAttribute('href');
    console.log(`Link ${i}: "${linkText}" -> ${linkHref}`);
  }
  
  // Check the window URL
  const url = window.url();
  console.log('Window URL:', url);
  
  await electronApp.close();
}); 
import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

test('diagnostic - check UI state', async () => {
  const electronApp = await electron.launch({
    args: [path.join(__dirname, 'dist-electron/main/index.cjs')],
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
  
  // Wait a bit for React to mount
  await window.waitForTimeout(5000);
  
  // Check what's actually in the body
  const bodyContent = await window.evaluate(() => {
    return {
      innerHTML: document.body.innerHTML,
      hasChildren: document.body.children.length > 0,
      title: document.title,
      url: window.location.href,
      readyState: document.readyState,
      scripts: Array.from(document.scripts).map(s => s.src),
      errors: window.console ? window.console.errors || [] : []
    };
  });
  
  console.log('=== DIAGNOSTIC INFO ===');
  console.log('Title:', bodyContent.title);
  console.log('URL:', bodyContent.url);
  console.log('Ready State:', bodyContent.readyState);
  console.log('Body has children:', bodyContent.hasChildren);
  console.log('Body innerHTML length:', bodyContent.innerHTML.length);
  console.log('Scripts loaded:', bodyContent.scripts.length);
  console.log('Body content preview:', bodyContent.innerHTML.substring(0, 1000));
  
  // Take a screenshot
  await window.screenshot({ path: 'diagnostic-screenshot.png' });
  
  await electronApp.close();
});

test('diagnostic - check sidebar elements', async () => {
  const electronApp = await electron.launch({
    args: [path.join(__dirname, 'dist-electron/main/index.cjs')],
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
  await window.locator('[data-testid=\"sidebar\"]').waitFor({ timeout: 15000 });
  
  // Take a screenshot for debugging
  await window.screenshot({ path: 'sidebar-diagnostic.png' });
  
  // Check what's in the sidebar
  const sidebar = window.locator('[data-testid=\"sidebar\"]');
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
    console.log(`Link ${i}: \"${linkText}\" -> ${linkHref}`);
  }
  
  // Check the window URL
  const url = window.url();
  console.log('Window URL:', url);
  
  await electronApp.close();
});

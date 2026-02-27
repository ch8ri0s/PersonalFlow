import { _electron as electron } from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

const PROJECT_ROOT = cwd();

async function main() {
  console.log('Cleaning test data...');

  const app = await electron.launch({
    args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      ELECTRON_USER_DATA: path.join(PROJECT_ROOT, 'electron-data-test-ingestion'),
    },
    timeout: 60000,
  });

  // Wait for windows to appear
  await new Promise(r => setTimeout(r, 5000));
  const allWindows = app.windows();
  console.log(`Found ${allWindows.length} windows`);

  let mainPage = null;
  for (const w of allWindows) {
    try {
      const t = await w.title();
      console.log(`  Window: "${t}"`);
      if (!t.includes('DevTools')) {
        mainPage = w;
      }
    } catch (e) {
      // ignore
    }
  }

  if (!mainPage) {
    mainPage = await app.firstWindow({ timeout: 30000 });
  }

  mainPage.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      console.log(`[${type.toUpperCase()}] ${msg.text().substring(0, 300)}`);
    }
  });

  console.log('Waiting 15s for services to init...');
  await mainPage.waitForTimeout(15000);

  // Get page content
  const bodyText = await mainPage.evaluate(() =>
    document.body?.innerText?.substring(0, 1500)
  );
  console.log('\n=== Page Content ===');
  console.log(bodyText);

  // Check for links
  const links = await mainPage.evaluate(() =>
    Array.from(document.querySelectorAll('a'))
      .map((a) => `${a.getAttribute('href')} | ${a.textContent?.trim()}`)
      .join('\n')
  );
  console.log('\n=== Links ===');
  console.log(links || '(none)');

  // Try clicking contacts
  try {
    const contactsLink = mainPage.locator('a[href*="contacts"]').first();
    if (await contactsLink.isVisible({ timeout: 2000 })) {
      console.log('\nContacts link found, clicking...');
      await contactsLink.click();
      await mainPage.waitForTimeout(2000);

      // Check for add button
      const addBtn = mainPage.getByRole('button', { name: /add contact/i });
      const addVisible = await addBtn
        .isVisible({ timeout: 3000 })
        .catch(() => false);
      console.log('Add contact button visible:', addVisible);
    } else {
      console.log('\nContacts link NOT visible');
    }
  } catch (e) {
    console.log('Error navigating:', e.message);
  }

  await app.close();
  console.log('\nDone');
}

main().catch((e) => {
  console.error('FATAL:', e.message);
  process.exit(1);
});

#!/usr/bin/env node

/**
 * Tailwind CSS 4.x Migration Script for PersonalFlow
 * Automates the migration process with safety checks
 */

const fs = require('fs');
const path = require('path');

console.log('🚀 Starting Tailwind CSS 4.x Migration...');

// Phase 1: Backup current files
console.log('📦 Creating backups...');
const backupFiles = [
  'tailwind.config.js',
  'src/renderer/src/tailwind.css',
  'src/renderer/src/index.css',
  'package.json'
];

backupFiles.forEach(file => {
  if (fs.existsSync(file)) {
    fs.copyFileSync(file, `${file}.v3.backup`);
    console.log(`✅ Backed up ${file}`);
  }
});

// Phase 2: Generate new Tailwind v4 config
const v4Config = `@import "tailwindcss";
@import "../../../figma_export/styles/globals.css";

@source "src/renderer/src/**/*.{js,ts,jsx,tsx}";
@source "src/renderer/index.html";

@theme {
  /* Your existing theme configuration is already v4 ready! */
  --default-font-family: "Inter", ui-sans-serif, system-ui, sans-serif;
  
  /* Brand colors */
  --color-brand-50: #f0f9ff;
  --color-brand-100: #e0f2fe;
  --color-brand-200: #bae6fd;
  --color-brand-300: #7dd3fc;
  --color-brand-400: #38bdf8;
  --color-brand-500: #0ea5e9;
  --color-brand-600: #0284c7;
  --color-brand-700: #0369a1;
  --color-brand-800: #075985;
  --color-brand-900: #0c4a6e;
  
  /* Container */
  --container: 2rem;
  --container-center: true;
  --container-2xl: 1400px;
  
  /* Your existing spacing, colors, etc. */
  --spacing-2: 0.5rem;
  --spacing-3: 0.75rem;
  --spacing-4: 1rem;
  --spacing-5: 1.25rem;
  --spacing-6: 1.5rem;
  --spacing-8: 2rem;
  --spacing-10: 2.5rem;
  --spacing-12: 3rem;
  
  /* Radius */
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 10px;
}

/* Keep your existing utilities */
@layer utilities {
  .u-focus-ring {
    outline: 2px solid theme(colors.brand.600);
    outline-offset: 2px;
  }
  .u-strip-surface {
    background-color: theme(colors.white);
    box-shadow: none;
  }
}
`;

console.log('🔧 Generating v4 configuration...');
// Don't overwrite yet - just show what would be generated
console.log('Generated config preview (not applied yet):');
console.log('=====================================');
console.log(v4Config.substring(0, 500) + '...');

// Phase 3: Update package.json dependencies (preview)
const packageUpdates = {
  'tailwindcss': '^4.0.0-alpha.30',
  '@tailwindcss/forms': '^0.6.0',
  '@tailwindcss/typography': '^0.6.0'
};

console.log('\n📦 Package.json updates needed:');
Object.entries(packageUpdates).forEach(([pkg, version]) => {
  console.log(`  ${pkg}: ${version}`);
});

console.log('\n⚠️  This is a DRY RUN. To apply changes:');
console.log('1. Review the generated configuration above');
console.log('2. Update your package.json with the new versions');
console.log('3. Run: npm install');
console.log('4. Replace your tailwind.css with the new configuration');
console.log('5. Test your application thoroughly');
console.log('\n✅ Migration prep complete! Backups created.');
#!/usr/bin/env node

/**
 * Fix Hardcoded Colors Script
 *
 * This script helps identify and fix hardcoded colors in the codebase.
 * It provides a systematic approach to replace hardcoded colors with semantic tokens.
 */

const fs = require('fs');
const path = require('path');

console.log('🎨 Hardcoded Colors Fix Script');
console.log('==============================\n');

// Color mappings from hardcoded to semantic tokens
const colorMappings = {
  // Text colors
  'text-gray-900': 'text-foreground',
  'text-gray-800': 'text-foreground',
  'text-gray-700': 'text-foreground',
  'text-gray-600': 'text-muted-foreground',
  'text-gray-500': 'text-muted-foreground',
  'text-gray-400': 'text-muted-foreground',
  'text-gray-300': 'text-muted-foreground',
  'text-gray-200': 'text-muted-foreground',
  'text-gray-100': 'text-foreground',
  'text-white': 'text-primary-foreground',
  
  // Background colors
  'bg-gray-900': 'bg-background',
  'bg-gray-800': 'bg-muted',
  'bg-gray-700': 'bg-muted',
  'bg-gray-600': 'bg-muted',
  'bg-gray-500': 'bg-muted',
  'bg-gray-400': 'bg-muted',
  'bg-gray-300': 'bg-muted',
  'bg-gray-200': 'bg-muted',
  'bg-gray-100': 'bg-muted',
  'bg-gray-50': 'bg-muted',
  'bg-white': 'bg-background',
  
  // Border colors
  'border-gray-900': 'border-border',
  'border-gray-800': 'border-border',
  'border-gray-700': 'border-border',
  'border-gray-600': 'border-border',
  'border-gray-500': 'border-border',
  'border-gray-400': 'border-border',
  'border-gray-300': 'border-border',
  'border-gray-200': 'border-border',
  'border-gray-100': 'border-border',
  
  // Brand colors (replace with blue variants)
  'text-brand-600': 'text-blue-primary',
  'text-brand-500': 'text-blue-primary',
  'text-brand-400': 'text-blue-primary',
  'bg-brand-600': 'bg-blue-primary',
  'bg-brand-500': 'bg-blue-primary',
  'bg-brand-400': 'bg-blue-primary',
  'bg-brand-100': 'bg-blue-accent',
  'bg-brand-50': 'bg-blue-accent',
  
  // Error colors
  'text-error-600': 'text-destructive',
  'text-error-500': 'text-destructive',
  'text-error-400': 'text-destructive',
  'bg-error-600': 'bg-destructive',
  'bg-error-500': 'bg-destructive',
  'bg-error-400': 'bg-destructive',
  'bg-error-100': 'bg-destructive/10',
  'bg-error-50': 'bg-destructive/10',
  
  // Success colors
  'text-success-600': 'text-green-600',
  'text-success-500': 'text-green-600',
  'text-success-400': 'text-green-600',
  'bg-success-600': 'bg-green-600',
  'bg-success-500': 'bg-green-600',
  'bg-success-400': 'bg-green-600',
  'bg-success-100': 'bg-green-100',
  'bg-success-50': 'bg-green-100',
  
  // Warning colors
  'text-warning-600': 'text-yellow-600',
  'text-warning-500': 'text-yellow-600',
  'text-warning-400': 'text-yellow-600',
  'bg-warning-600': 'bg-yellow-600',
  'bg-warning-500': 'bg-yellow-600',
  'bg-warning-400': 'bg-yellow-600',
  'bg-warning-100': 'bg-yellow-100',
  'bg-warning-50': 'bg-yellow-100',
  
  // Info colors
  'text-info-600': 'text-blue-600',
  'text-info-500': 'text-blue-600',
  'text-info-400': 'text-blue-600',
  'bg-info-600': 'bg-blue-600',
  'bg-info-500': 'bg-blue-600',
  'bg-info-400': 'bg-blue-600',
  'bg-info-100': 'bg-blue-100',
  'bg-info-50': 'bg-blue-100',
};

// CSS custom property mappings
const cssPropertyMappings = {
  'var(--color-gray-900)': 'var(--color-foreground)',
  'var(--color-gray-800)': 'var(--color-foreground)',
  'var(--color-gray-700)': 'var(--color-foreground)',
  'var(--color-gray-600)': 'var(--color-muted-foreground)',
  'var(--color-gray-500)': 'var(--color-muted-foreground)',
  'var(--color-gray-400)': 'var(--color-muted-foreground)',
  'var(--color-gray-300)': 'var(--color-muted-foreground)',
  'var(--color-gray-200)': 'var(--color-border)',
  'var(--color-gray-100)': 'var(--color-muted)',
  'var(--color-gray-50)': 'var(--color-muted)',
  
  'var(--color-brand-600)': 'var(--color-blue-primary)',
  'var(--color-brand-500)': 'var(--color-blue-primary)',
  'var(--color-brand-400)': 'var(--color-blue-primary)',
  'var(--color-brand-100)': 'var(--color-blue-accent)',
  'var(--color-brand-50)': 'var(--color-blue-accent)',
  
  'var(--surface-default)': 'var(--color-background)',
  'var(--surface-contrast)': 'var(--color-card)',
  
  'var(--hover-bg)': 'var(--color-accent)',
  'var(--hover-bg-dark)': 'var(--color-accent)',
};

function findHardcodedColors(directory) {
  const hardcodedColors = [];
  
  function scanDirectory(dir) {
    const files = fs.readdirSync(dir);
    
    for (const file of files) {
      const filePath = path.join(dir, file);
      const stat = fs.statSync(filePath);
      
      if (stat.isDirectory() && !file.startsWith('.') && file !== 'node_modules') {
        scanDirectory(filePath);
      } else if (file.endsWith('.tsx') || file.endsWith('.ts')) {
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          
          // Check for hardcoded Tailwind colors
          for (const [hardcoded, semantic] of Object.entries(colorMappings)) {
            if (content.includes(hardcoded)) {
              hardcodedColors.push({
                file: filePath,
                hardcoded,
                semantic,
                type: 'tailwind'
              });
            }
          }
          
          // Check for hardcoded CSS custom properties
          for (const [hardcoded, semantic] of Object.entries(cssPropertyMappings)) {
            if (content.includes(hardcoded)) {
              hardcodedColors.push({
                file: filePath,
                hardcoded,
                semantic,
                type: 'css-property'
              });
            }
          }
          
          // Check for hex colors
          const hexMatches = content.match(/#[0-9a-fA-F]{3,6}/g);
          if (hexMatches) {
            hexMatches.forEach(hex => {
              hardcodedColors.push({
                file: filePath,
                hardcoded: hex,
                semantic: 'NEEDS_MANUAL_REPLACEMENT',
                type: 'hex'
              });
            });
          }
          
        } catch (error) {
          console.log(`Error reading ${filePath}: ${error.message}`);
        }
      }
    }
  }
  
  scanDirectory(directory);
  return hardcodedColors;
}

function showHardcodedColors() {
  console.log('🔍 Scanning for hardcoded colors...\n');
  
  const hardcodedColors = findHardcodedColors('src/renderer/src');
  
  if (hardcodedColors.length === 0) {
    console.log('✅ No hardcoded colors found!');
    return;
  }
  
  console.log(`📊 Found ${hardcodedColors.length} hardcoded color instances:\n`);
  
  // Group by file
  const byFile = {};
  hardcodedColors.forEach(item => {
    if (!byFile[item.file]) {
      byFile[item.file] = [];
    }
    byFile[item.file].push(item);
  });
  
  Object.entries(byFile).forEach(([file, items]) => {
    console.log(`📁 ${file}:`);
    items.forEach(item => {
      console.log(`   ${item.type}: ${item.hardcoded} → ${item.semantic}`);
    });
    console.log('');
  });
}

function showMigrationGuide() {
  console.log('📋 Migration Guide:');
  console.log('==================\n');
  
  console.log('🎯 Tailwind Color Mappings:');
  console.log('===========================\n');
  
  Object.entries(colorMappings).forEach(([hardcoded, semantic]) => {
    console.log(`${hardcoded} → ${semantic}`);
  });
  
  console.log('\n🎨 CSS Custom Property Mappings:');
  console.log('================================\n');
  
  Object.entries(cssPropertyMappings).forEach(([hardcoded, semantic]) => {
    console.log(`${hardcoded} → ${semantic}`);
  });
  
  console.log('\n💡 Best Practices:');
  console.log('==================\n');
  
  console.log('✅ Use semantic color tokens:');
  console.log('   • text-foreground for primary text');
  console.log('   • text-muted-foreground for secondary text');
  console.log('   • bg-background for main backgrounds');
  console.log('   • bg-muted for subtle backgrounds');
  console.log('   • border-border for borders');
  console.log('   • text-destructive for error states');
  console.log('   • bg-blue-primary for primary actions');
  console.log('   • bg-blue-accent for hover states');
  
  console.log('\n❌ Avoid hardcoded colors:');
  console.log('   • text-gray-600 → text-muted-foreground');
  console.log('   • bg-gray-100 → bg-muted');
  console.log('   • border-gray-200 → border-border');
  console.log('   • text-brand-600 → text-blue-primary');
  
  console.log('\n🔧 Manual Replacements Needed:');
  console.log('=============================\n');
  
  console.log('Some colors need manual replacement based on context:');
  console.log('• Hex colors (#3b82f6) → Use appropriate semantic token');
  console.log('• RGB colors (rgb(59, 130, 246)) → Use appropriate semantic token');
  console.log('• HSL colors (hsl(221, 83%, 53%)) → Use appropriate semantic token');
}

function showPriorityFiles() {
  console.log('🚨 Priority Files to Fix:');
  console.log('=========================\n');
  
  const priorityFiles = [
    'src/renderer/src/components/ContactEnhancement/EnhancementSidebarPortal.tsx',
    'src/renderer/src/components/ContactEnhancement/EnhancedEnhancementSidebar.tsx',
    'src/renderer/src/components/UnifiedAddContactModal.tsx',
    'src/renderer/src/components/FeedbackWidget.tsx',
    'src/renderer/src/components/ContactList.tsx',
    'src/renderer/src/components/EnhancedCompanyDetailView.tsx',
    'src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx',
    'src/renderer/src/components/AIAssistant/panels/ReminderIntelligencePanel.tsx',
    'src/renderer/src/components/ContactEnrichment/EnrichmentHistoryPanel.tsx',
    'src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx'
  ];
  
  priorityFiles.forEach(file => {
    console.log(`• ${file}`);
  });
  
  console.log('\nThese files contain the most hardcoded colors and should be fixed first.');
}

// Main execution
console.log('Welcome to the Hardcoded Colors Fix Script!\n');

console.log('This script helps identify and fix hardcoded colors in your codebase.');
console.log('It provides mappings from hardcoded colors to semantic design tokens.\n');

showHardcodedColors();
showMigrationGuide();
showPriorityFiles();

console.log('\n✨ Next Steps:');
console.log('==============\n');
console.log('1. Review the hardcoded colors found above');
console.log('2. Use the migration guide to replace colors systematically');
console.log('3. Start with priority files for maximum impact');
console.log('4. Test in both light and dark modes after each change');
console.log('5. Ensure proper contrast ratios for accessibility');
console.log('');
console.log('🎯 Remember: The goal is to use semantic color tokens that automatically');
console.log('   adapt to light and dark themes through CSS custom properties.');






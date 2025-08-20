#!/usr/bin/env node

/**
 * Design System Migration Script
 * 
 * This script helps migrate existing components to use the new clean design system
 * with shadcn components through the barrel exports.
 */

const fs = require('fs');
const path = require('path');

console.log('🎨 Design System Migration Helper');
console.log('=================================\n');

// Common migration patterns for shadcn components
const migrationPatterns = [
  {
    name: 'Button Components (shadcn)',
    old: [
      'button-primary',
      'button-secondary', 
      'button-destructive',
      'button-ghost',
      'btn btn-primary btn-md',
      'btn btn-secondary btn-md',
      'btn btn-destructive btn-md',
      'btn btn-ghost btn-md'
    ],
    newClasses: [
      '<Button variant="default" size="default">Primary</Button>',
      '<Button variant="secondary" size="default">Secondary</Button>',
      '<Button variant="destructive" size="default">Delete</Button>',
      '<Button variant="ghost" size="default">Ghost</Button>',
      '<Button variant="default" size="default">Primary</Button>',
      '<Button variant="secondary" size="default">Secondary</Button>',
      '<Button variant="destructive" size="default">Delete</Button>',
      '<Button variant="ghost" size="default">Ghost</Button>'
    ],
    description: 'Use shadcn Button component with proper variants'
  },
  {
    name: 'Card Components (shadcn)',
    old: [
      'card-shadcn',
      'modal-shadcn',
      'card',
      'card-header',
      'card-body',
      'card-footer'
    ],
    newClasses: [
      '<Card padding="md" elevation="sm">',
      '<Card padding="md" elevation="sm">',
      '<Card padding="md" elevation="sm">',
      '<CardHeader>',
      '<CardContent>',
      '<CardFooter>'
    ],
    description: 'Use shadcn Card component with proper structure'
  },
  {
    name: 'Input Components (shadcn)',
    old: [
      'input-shadcn',
      'input'
    ],
    newClasses: [
      '<Input type="text" placeholder="Enter text..." />',
      '<Input type="text" placeholder="Enter text..." />'
    ],
    description: 'Use shadcn Input component'
  },
  {
    name: 'Form Components (shadcn)',
    old: [
      'form-group',
      'form-label',
      'form-input'
    ],
    newClasses: [
      '<FormItem>',
      '<FormLabel>Label</FormLabel>',
      '<FormControl><Input /></FormControl>'
    ],
    description: 'Use shadcn Form components'
  },
  {
    name: 'Dialog Components (shadcn)',
    old: [
      'modal',
      'modal-content',
      'modal-header'
    ],
    newClasses: [
      '<Dialog>',
      '<DialogContent>',
      '<DialogHeader>'
    ],
    description: 'Use shadcn Dialog components'
  }
];

// Import patterns for shadcn components
const importPatterns = [
  {
    name: 'UI Components Import',
    old: [
      "import { Button } from './ui/button'",
      "import { Input } from './ui/input'",
      "import { Card } from './ui/card'"
    ],
    new: [
      "import { Button } from '@/components/ui'",
      "import { Input } from '@/components/ui'",
      "import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui'"
    ],
    description: 'Use barrel exports from components/ui'
  },
  {
    name: 'Direct UI Import',
    old: [
      "import { Button } from '../../ui/button'",
      "import { Input } from '../../ui/input'"
    ],
    new: [
      "import { Button } from '@/components/ui'",
      "import { Input } from '@/components/ui'"
    ],
    description: 'Use centralized barrel exports'
  }
];

function showMigrationPatterns() {
  console.log('📋 Migration Patterns:');
  console.log('=====================\n');
  
  migrationPatterns.forEach(({ name, old, newClasses, description }) => {
    console.log(`🔧 ${name}:`);
    console.log(`   ${description}`);
    console.log('');
    
    old.forEach((oldClass, index) => {
      console.log(`   ${oldClass} → ${newClasses[index]}`);
    });
    
    console.log('');
  });
}

function showImportPatterns() {
  console.log('📦 Import Patterns:');
  console.log('==================\n');
  
  importPatterns.forEach(({ name, old, new: newImports, description }) => {
    console.log(`🔧 ${name}:`);
    console.log(`   ${description}`);
    console.log('');
    
    old.forEach((oldImport, index) => {
      console.log(`   ${oldImport} → ${newImports[index]}`);
    });
    
    console.log('');
  });
}

function showShadcnComponentSystem() {
  console.log('🧩 Shadcn Component System:');
  console.log('===========================\n');
  
  console.log('🎯 Button Components:');
  console.log('   import { Button } from "@/components/ui"');
  console.log('   <Button variant="default" size="default">Primary</Button>');
  console.log('   <Button variant="secondary" size="sm">Secondary</Button>');
  console.log('   <Button variant="destructive" size="lg">Delete</Button>');
  console.log('   <Button variant="ghost">Ghost</Button>');
  console.log('   <Button variant="outline">Outline</Button>');
  console.log('   <Button variant="link">Link</Button>');
  console.log('');
  
  console.log('📦 Card Components:');
  console.log('   import { Card, CardHeader, CardContent, CardFooter } from "@/components/ui"');
  console.log('   <Card padding="md" elevation="sm">');
  console.log('     <CardHeader>');
  console.log('       <CardTitle>Title</CardTitle>');
  console.log('       <CardDescription>Description</CardDescription>');
  console.log('     </CardHeader>');
  console.log('     <CardContent>Content</CardContent>');
  console.log('     <CardFooter>Actions</CardFooter>');
  console.log('   </Card>');
  console.log('');
  
  console.log('📝 Input Components:');
  console.log('   import { Input } from "@/components/ui"');
  console.log('   <Input type="text" placeholder="Enter text..." />');
  console.log('   <Input type="email" placeholder="Enter email..." />');
  console.log('   <Input type="password" placeholder="Enter password..." />');
  console.log('');
  
  console.log('📋 Form Components:');
  console.log('   import { FormItem, FormLabel, FormControl, FormMessage } from "@/components/ui"');
  console.log('   <FormItem>');
  console.log('     <FormLabel>Email</FormLabel>');
  console.log('     <FormControl>');
  console.log('       <Input type="email" />');
  console.log('     </FormControl>');
  console.log('     <FormMessage />');
  console.log('   </FormItem>');
  console.log('');
  
  console.log('🗨️  Dialog Components:');
  console.log('   import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui"');
  console.log('   <Dialog>');
  console.log('     <DialogContent>');
  console.log('       <DialogHeader>');
  console.log('         <DialogTitle>Title</DialogTitle>');
  console.log('       </DialogHeader>');
  console.log('       Content here');
  console.log('     </DialogContent>');
  console.log('   </Dialog>');
  console.log('');
  
  console.log('🏷️  Badge Components:');
  console.log('   import { Badge } from "@/components/ui"');
  console.log('   <Badge variant="default">Default</Badge>');
  console.log('   <Badge variant="secondary">Secondary</Badge>');
  console.log('   <Badge variant="destructive">Destructive</Badge>');
  console.log('');
  
  console.log('📊 Table Components:');
  console.log('   import { Table, TableHeader, TableBody, TableRow, TableCell } from "@/components/ui"');
  console.log('   <Table>');
  console.log('     <TableHeader>');
  console.log('       <TableRow>');
  console.log('         <TableHeaderCell>Name</TableHeaderCell>');
  console.log('       </TableRow>');
  console.log('     </TableHeader>');
  console.log('     <TableBody>');
  console.log('       <TableRow>');
  console.log('         <TableCell>John Doe</TableCell>');
  console.log('       </TableRow>');
  console.log('     </TableBody>');
  console.log('   </Table>');
  console.log('');
}

function showAvailableComponents() {
  console.log('📚 Available Shadcn Components:');
  console.log('===============================\n');
  
  console.log('🎯 Core Components:');
  console.log('   • Button (variants: default, destructive, outline, secondary, ghost, link)');
  console.log('   • Input (with proper focus states)');
  console.log('   • Card (with padding and elevation options)');
  console.log('   • Badge (variants: default, secondary, destructive)');
  console.log('   • Avatar (with fallback support)');
  console.log('');
  
  console.log('📋 Form Components:');
  console.log('   • Select (with groups and separators)');
  console.log('   • Checkbox');
  console.log('   • RadioGroup');
  console.log('   • Switch');
  console.log('   • Label');
  console.log('   • FormItem, FormLabel, FormControl, FormMessage');
  console.log('');
  
  console.log('🗨️  Overlay Components:');
  console.log('   • Dialog (with header, content, footer)');
  console.log('   • Popover (with trigger and content)');
  console.log('   • Tooltip (with provider and content)');
  console.log('   • DropdownMenu (with all variants)');
  console.log('');
  
  console.log('📊 Data Display:');
  console.log('   • Table (with header, body, rows, cells)');
  console.log('   • VirtualizedDataTable (for large datasets)');
  console.log('   • DataTableToolbar (with search and filters)');
  console.log('   • TablePagination, TableLoadingState, etc.');
  console.log('');
  
  console.log('🔧 Utility Components:');
  console.log('   • Separator');
  console.log('   • Progress');
  console.log('   • Tabs (with content, list, trigger)');
  console.log('   • Alert (with title and description)');
  console.log('   • Textarea');
  console.log('   • DateRangePicker');
  console.log('');
}

function showColorSystem() {
  console.log('🎨 Color System (CSS Custom Properties):');
  console.log('========================================\n');
  
  console.log('🌈 Light Theme Colors:');
  console.log('   --color-background: #fefefe');
  console.log('   --color-foreground: #3c2f2a');
  console.log('   --color-primary: #3c2f2a');
  console.log('   --color-blue-primary: #3b82f6');
  console.log('   --color-destructive: #d4183d');
  console.log('');
  
  console.log('🌙 Dark Theme Colors:');
  console.log('   --color-background: #1a1612');
  console.log('   --color-foreground: #f5f1eb');
  console.log('   --color-primary: #f5f1eb');
  console.log('   --color-blue-primary: #60a5fa');
  console.log('   --color-destructive: #dc2626');
  console.log('');
  
  console.log('🎯 Shadcn Color Tokens:');
  console.log('   • bg-primary, text-primary-foreground');
  console.log('   • bg-secondary, text-secondary-foreground');
  console.log('   • bg-destructive, text-destructive-foreground');
  console.log('   • bg-muted, text-muted-foreground');
  console.log('   • border-input, ring-ring');
  console.log('');
}

function showTypographySystem() {
  console.log('📝 Typography System:');
  console.log('====================\n');
  
  console.log('🔤 Font Family:');
  console.log('   Inter (400, 500, 600, 700 weights)');
  console.log('');
  
  console.log('📏 Font Sizes:');
  console.log('   text-xs: 0.75rem (12px)');
  console.log('   text-sm: 0.875rem (14px)');
  console.log('   text-base: 1rem (16px)');
  console.log('   text-lg: 1.125rem (18px)');
  console.log('   text-xl: 1.25rem (20px)');
  console.log('   text-2xl: 1.5rem (24px)');
  console.log('');
  
  console.log('⚖️  Font Weights:');
  console.log('   font-normal: 400');
  console.log('   font-medium: 500');
  console.log('   font-semibold: 600');
  console.log('   font-bold: 700');
  console.log('');
}

function showBestPractices() {
  console.log('🎯 Best Practices:');
  console.log('==================\n');
  
  console.log('✅ Do:');
  console.log('   - Import from "@/components/ui" barrel exports');
  console.log('   - Use proper shadcn component variants');
  console.log('   - Use semantic color tokens (bg-primary, text-destructive)');
  console.log('   - Maintain consistent spacing (4px base unit)');
  console.log('   - Use proper typography hierarchy');
  console.log('   - Include focus states (built into shadcn components)');
  console.log('');
  
  console.log('❌ Don\'t:');
  console.log('   - Import directly from individual component files');
  console.log('   - Use hardcoded colors instead of design tokens');
  console.log('   - Mix different spacing systems');
  console.log('   - Skip accessibility features (built into shadcn)');
  console.log('   - Use inconsistent font weights');
  console.log('   - Ignore dark mode compatibility');
  console.log('');
}

function showMigrationSteps() {
  console.log('🚀 Migration Steps:');
  console.log('===================\n');
  
  console.log('1. 📋 Update Import Statements');
  console.log('   - Change from individual imports to barrel exports');
  console.log('   - Use "@/components/ui" for all UI components');
  console.log('   - Remove direct imports from ui/shadcn/*');
  console.log('');
  
  console.log('2. 🔧 Update Component Usage');
  console.log('   - Replace custom button classes with <Button variant="...">');
  console.log('   - Replace custom card classes with <Card> structure');
  console.log('   - Replace custom input classes with <Input>');
  console.log('   - Use proper shadcn component variants');
  console.log('');
  
  console.log('3. 🎨 Update Color Usage');
  console.log('   - Replace hardcoded colors with shadcn color tokens');
  console.log('   - Use semantic tokens (bg-primary, text-destructive)');
  console.log('   - Test in both light and dark modes');
  console.log('');
  
  console.log('4. 📝 Standardize Typography');
  console.log('   - Use consistent font sizes and weights');
  console.log('   - Follow heading hierarchy (h1 > h2 > h3 > h4)');
  console.log('   - Maintain proper line heights');
  console.log('');
  
  console.log('5. ✅ Test and Validate');
  console.log('   - Test in both light and dark modes');
  console.log('   - Verify accessibility (built into shadcn)');
  console.log('   - Check responsive behavior');
  console.log('   - Ensure consistent spacing');
  console.log('');
}

// Main execution
console.log('Welcome to the Shadcn Design System Migration Helper!\n');

console.log('This tool will help you migrate your existing components to use the shadcn design system.');
console.log('The system provides:');
console.log('• Consistent shadcn components with proper variants');
console.log('• Barrel exports for clean imports');
console.log('• Semantic color system with dark mode support');
console.log('• Built-in accessibility features');
console.log('• Type-safe component props');
console.log('');

showMigrationPatterns();
showImportPatterns();
showShadcnComponentSystem();
showAvailableComponents();
showColorSystem();
showTypographySystem();
showBestPractices();
showMigrationSteps();

console.log('📚 Additional Resources:');
console.log('=======================\n');
console.log('• Design System Guide: docs/DESIGN_SYSTEM_GUIDE.md');
console.log('• Shadcn Components: src/renderer/src/ui/shadcn/');
console.log('• Barrel Exports: src/renderer/src/components/ui/index.ts');
console.log('• Main UI Exports: src/renderer/src/ui/index.ts');
console.log('• Tailwind CSS: https://tailwindcss.com/docs');
console.log('');

console.log('✨ Happy migrating! Your UI will be cleaner and more consistent with shadcn.');

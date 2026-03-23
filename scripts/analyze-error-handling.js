#!/usr/bin/env node

/**
 * Error Handling Pattern Analysis Script
 * Analyzes the codebase for error handling patterns and provides migration recommendations
 */

const fs = require('fs');
const path = require('path');

// Configuration
const SRC_DIR = path.join(__dirname, '../src');
const PATTERNS = {
  // Modern patterns (good)
  MODERN: {
    'withServiceErrorHandling': 0,
    'withDatabaseErrorHandling': 0, 
    'withApiErrorHandling': 0,
    'UnifiedHandlerFactory': 0,
    'withTransaction': 0,
    'withComponentErrorHandling': 0,
    'withValidationErrorHandling': 0
  },
  
  // Legacy patterns (should be migrated)
  LEGACY: {
    'try.*catch.*error': 0,
    'Promise\\.reject': 0,
    '\\.catch\\(': 0,
    'throw new Error': 0
  },
  
  // Context indicators
  CONTEXT: {
    'ipcMain.handle': 0,
    'export class.*Service': 0,
    'db\\.dbRun|db\\.dbGet|db\\.dbAll': 0,
    'axios\\.|fetch\\(': 0,
    'React\\.': 0
  }
};

/**
 * Recursively get all TypeScript files
 */
function getAllTsFiles(dir, files = []) {
  const items = fs.readdirSync(dir);
  
  for (const item of items) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    
    if (stat.isDirectory() && !item.startsWith('.') && !item.includes('node_modules')) {
      getAllTsFiles(fullPath, files);
    } else if (item.endsWith('.ts') || item.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  
  return files;
}

/**
 * Analyze a file's error handling patterns
 */
function analyzeFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const relativePath = path.relative(SRC_DIR, filePath);
  
  const analysis = {
    file: relativePath,
    lineCount: content.split('\n').length,
    patterns: {
      modern: [],
      legacy: [],
      context: []
    },
    score: 0,
    recommendations: []
  };

  // Check modern patterns
  Object.keys(PATTERNS.MODERN).forEach(pattern => {
    const regex = new RegExp(pattern, 'g');
    const matches = content.match(regex);
    if (matches) {
      PATTERNS.MODERN[pattern] += matches.length;
      analysis.patterns.modern.push({ pattern, count: matches.length });
    }
  });

  // Check legacy patterns  
  Object.keys(PATTERNS.LEGACY).forEach(pattern => {
    const regex = new RegExp(pattern, 'g');
    const matches = content.match(regex);
    if (matches) {
      PATTERNS.LEGACY[pattern] += matches.length;
      analysis.patterns.legacy.push({ pattern, count: matches.length });
    }
  });

  // Check context indicators
  Object.keys(PATTERNS.CONTEXT).forEach(pattern => {
    const regex = new RegExp(pattern, 'g');
    const matches = content.match(regex);
    if (matches) {
      PATTERNS.CONTEXT[pattern] += matches.length;
      analysis.patterns.context.push({ pattern, count: matches.length });
    }
  });

  // Calculate score (modern patterns good, legacy patterns bad)
  const modernScore = analysis.patterns.modern.reduce((sum, p) => sum + p.count, 0);
  const legacyScore = analysis.patterns.legacy.reduce((sum, p) => sum + p.count, 0);
  analysis.score = Math.max(0, modernScore - legacyScore);

  // Generate recommendations
  if (legacyScore > modernScore) {
    analysis.recommendations.push('PRIORITY: Migrate legacy error handling patterns');
  }
  
  // Context-specific recommendations
  const hasIpcHandlers = analysis.patterns.context.some(p => p.pattern === 'ipcMain.handle');
  const hasModernHandlers = analysis.patterns.modern.some(p => p.pattern === 'UnifiedHandlerFactory');
  if (hasIpcHandlers && !hasModernHandlers) {
    analysis.recommendations.push('Migrate IPC handlers to UnifiedHandlerFactory');
  }

  const hasServiceClass = analysis.patterns.context.some(p => p.pattern.includes('Service'));
  const hasModernServiceError = analysis.patterns.modern.some(p => p.pattern === 'withServiceErrorHandling');
  if (hasServiceClass && !hasModernServiceError) {
    analysis.recommendations.push('Add withServiceErrorHandling to service methods');
  }

  const hasDbOperations = analysis.patterns.context.some(p => p.pattern.includes('db\\.'));
  const hasTransactionWrapper = analysis.patterns.modern.some(p => p.pattern === 'withTransaction');
  if (hasDbOperations && !hasTransactionWrapper) {
    analysis.recommendations.push('Use DatabaseTransactionMixin for database operations');
  }

  return analysis;
}

/**
 * Generate summary report
 */
function generateReport(analyses) {
  const totalFiles = analyses.length;
  const filesWithModern = analyses.filter(a => a.patterns.modern.length > 0).length;
  const filesWithLegacy = analyses.filter(a => a.patterns.legacy.length > 0).length;
  const filesNeedingMigration = analyses.filter(a => a.recommendations.length > 0).length;

  const avgScore = analyses.reduce((sum, a) => sum + a.score, 0) / totalFiles;
  
  // Sort by priority (lowest score = needs most work)
  const priorityFiles = analyses
    .filter(a => a.recommendations.length > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 10);

  return {
    summary: {
      totalFiles,
      filesWithModern,
      filesWithLegacy,
      filesNeedingMigration,
      modernPatternAdoption: Math.round((filesWithModern / totalFiles) * 100),
      avgScore: Math.round(avgScore * 100) / 100
    },
    patterns: {
      modern: PATTERNS.MODERN,
      legacy: PATTERNS.LEGACY,
      context: PATTERNS.CONTEXT
    },
    priorityFiles,
    recommendations: {
      immediate: priorityFiles.slice(0, 5),
      next: priorityFiles.slice(5, 10)
    }
  };
}

/**
 * Main analysis function
 */
function main() {
  console.log('🔍 Analyzing error handling patterns in PersonalFlow codebase...\n');

  const files = getAllTsFiles(SRC_DIR);
  console.log(`📁 Found ${files.length} TypeScript files\n`);

  const analyses = files.map(analyzeFile);
  const report = generateReport(analyses);

  // Print summary
  console.log('📊 ERROR HANDLING ANALYSIS SUMMARY');
  console.log('=====================================');
  console.log(`Total files analyzed: ${report.summary.totalFiles}`);
  console.log(`Files using modern patterns: ${report.summary.filesWithModern} (${report.summary.modernPatternAdoption}%)`);
  console.log(`Files using legacy patterns: ${report.summary.filesWithLegacy}`);
  console.log(`Files needing migration: ${report.summary.filesNeedingMigration}`);
  console.log(`Average error handling score: ${report.summary.avgScore}\n`);

  // Print pattern usage
  console.log('🔧 MODERN PATTERN USAGE');
  console.log('========================');
  Object.entries(report.patterns.modern).forEach(([pattern, count]) => {
    console.log(`${pattern.padEnd(30)} ${count} occurrences`);
  });

  console.log('\n⚠️  LEGACY PATTERN USAGE');
  console.log('========================');
  Object.entries(report.patterns.legacy).forEach(([pattern, count]) => {
    console.log(`${pattern.padEnd(30)} ${count} occurrences`);
  });

  console.log('\n🎯 PRIORITY MIGRATION FILES');
  console.log('============================');
  report.priorityFiles.slice(0, 5).forEach((file, index) => {
    console.log(`${index + 1}. ${file.file} (score: ${file.score})`);
    file.recommendations.forEach(rec => {
      console.log(`   • ${rec}`);
    });
    console.log();
  });

  // Generate migration plan
  console.log('📋 RECOMMENDED MIGRATION PLAN');
  console.log('==============================');
  console.log('Phase 1 (Immediate - High Impact):');
  report.recommendations.immediate.forEach((file, index) => {
    console.log(`${index + 1}. Migrate ${file.file}`);
    console.log(`   Lines: ${file.lineCount}, Recommendations: ${file.recommendations.length}`);
  });

  console.log('\nPhase 2 (Next Sprint):');
  report.recommendations.next.forEach((file, index) => {
    console.log(`${index + 1}. Migrate ${file.file}`);
    console.log(`   Lines: ${file.lineCount}, Recommendations: ${file.recommendations.length}`);
  });

  console.log('\n✅ COMPLETION METRICS');
  console.log('=====================');
  console.log(`Modern Pattern Adoption: ${report.summary.modernPatternAdoption}%`);
  console.log(`Target: 95%`);
  console.log(`Files Remaining: ${report.summary.filesNeedingMigration}`);
  console.log(`Estimated Effort: ${Math.ceil(report.summary.filesNeedingMigration / 5)} days`);

  // Save detailed report
  const reportPath = path.join(__dirname, '../docs/ERROR_HANDLING_ANALYSIS.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n💾 Detailed report saved to: ${reportPath}`);
}

if (require.main === module) {
  main();
}

module.exports = { analyzeFile, generateReport };
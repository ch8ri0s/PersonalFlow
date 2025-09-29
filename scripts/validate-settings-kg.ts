#!/usr/bin/env ts-node

/**
 * Settings KG Migration Validation Script
 *
 * This script validates that the settings functionality has been properly
 * migrated to the Knowledge Graph architecture.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as glob from 'glob';

interface ValidationResult {
  passed: boolean;
  component: string;
  issues: string[];
  kgUsage: string[];
  legacyUsage: string[];
}

class SettingsKGValidator {
  private results: ValidationResult[] = [];

  /**
   * Check if a file uses legacy settings patterns vs KG patterns
   */
  private checkFile(filePath: string): ValidationResult {
    const content = fs.readFileSync(filePath, 'utf-8');
    const fileName = path.basename(filePath);

    const result: ValidationResult = {
      passed: true,
      component: filePath.replace(process.cwd() + '/', ''),
      issues: [],
      kgUsage: [],
      legacyUsage: [],
    };

    // Check for KG patterns
    const kgPatterns = [
      /settings:get/g,
      /settings:set/g,
      /settings:getAll/g,
      /settings:getByCategory/g,
      /SettingsService/g,
      /EntityService.*Setting/g,
      /type.*=.*'Setting'/g,
    ];

    // Check for legacy patterns
    const legacyPatterns = [
      /SettingsStore/g,
      /localStorage\./g,
      /electron-store/g,
      /settings\.json/g,
      /configStore/g,
    ];

    // Check for KG usage
    kgPatterns.forEach((pattern) => {
      const matches = content.match(pattern);
      if (matches) {
        result.kgUsage.push(...matches.map((m) => `KG: ${m}`));
      }
    });

    // Check for legacy usage
    legacyPatterns.forEach((pattern) => {
      const matches = content.match(pattern);
      if (matches) {
        result.legacyUsage.push(...matches.map((m) => `Legacy: ${m}`));
        result.passed = false;
        result.issues.push(`Found legacy pattern: ${matches[0]}`);
      }
    });

    // Check specific UI patterns
    if (filePath.includes('useSettings.ts')) {
      // Check if using correct IPC calls
      if (!content.includes("window.api.invoke('settings:")) {
        result.issues.push('useSettings hook not using IPC calls');
        result.passed = false;
      }

      // Check for handler mismatches
      if (
        content.includes("invoke('settings:get')") &&
        !content.includes("invoke('settings:get',")
      ) {
        result.issues.push(
          'settings:get called without key parameter - handler expects key'
        );
        result.passed = false;
      }

      if (content.includes("invoke('settings:save'")) {
        result.issues.push(
          "settings:save handler doesn't exist - should use settings:set"
        );
        result.passed = false;
      }
    }

    // Check handler implementations
    if (filePath.includes('settingsHandlers.ts')) {
      if (!content.includes('settingsService')) {
        result.issues.push('Handler not using KG SettingsService');
        result.passed = false;
      }

      // Check for missing handlers
      if (!content.includes("'settings:save'")) {
        result.issues.push('Missing settings:save handler (UI expects it)');
        // This is actually expected - we need to add it or fix UI
      }
    }

    return result;
  }

  /**
   * Validate settings components
   */
  public validateSettings(): void {
    console.log('\n🔍 Validating Settings KG Migration...\n');

    // Check UI components
    const uiFiles = [
      'src/renderer/src/pages/Settings.tsx',
      'src/renderer/src/hooks/app/useSettings.ts',
      'src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx',
      'src/renderer/src/components/settings/panels/AISettingsPanel.tsx',
      'src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx',
    ];

    console.log('📱 Checking UI Components:');
    uiFiles.forEach((file) => {
      const fullPath = path.join(process.cwd(), file);
      if (fs.existsSync(fullPath)) {
        const result = this.checkFile(fullPath);
        this.results.push(result);
        this.printResult(result);
      } else {
        console.log(`  ⚠️  ${file} - File not found`);
      }
    });

    // Check handlers
    console.log('\n🔌 Checking IPC Handlers:');
    const handlerFiles = glob.sync('src/electron/handlers/**/*settings*.ts');
    handlerFiles.forEach((file) => {
      const result = this.checkFile(file);
      this.results.push(result);
      this.printResult(result);
    });

    // Check services
    console.log('\n⚙️  Checking Services:');
    const serviceFiles = [
      'src/services/kg/SettingsService.ts',
      'src/services/settings/SettingsService.ts', // Legacy?
    ];

    serviceFiles.forEach((file) => {
      const fullPath = path.join(process.cwd(), file);
      if (fs.existsSync(fullPath)) {
        const result = this.checkFile(fullPath);
        this.results.push(result);
        this.printResult(result);
      }
    });

    // Print summary
    this.printSummary();
  }

  private printResult(result: ValidationResult): void {
    const status = result.passed ? '✅' : '❌';
    console.log(`  ${status} ${result.component}`);

    if (result.issues.length > 0) {
      result.issues.forEach((issue) => {
        console.log(`     ⚠️  ${issue}`);
      });
    }

    if (result.kgUsage.length > 0) {
      console.log(`     ✓ Using KG: ${result.kgUsage.length} patterns`);
    }

    if (result.legacyUsage.length > 0) {
      console.log(`     ✗ Legacy: ${result.legacyUsage.length} patterns`);
    }
  }

  private printSummary(): void {
    console.log('\n' + '='.repeat(60));
    console.log('📊 SETTINGS KG MIGRATION SUMMARY');
    console.log('='.repeat(60));

    const passed = this.results.filter((r) => r.passed).length;
    const failed = this.results.filter((r) => !r.passed).length;
    const total = this.results.length;

    console.log(`✅ Passed: ${passed}/${total}`);
    console.log(`❌ Failed: ${failed}/${total}`);

    // Critical issues
    const criticalIssues = [
      'settings:get called without key parameter',
      "settings:save handler doesn't exist",
      'Missing settings:save handler',
    ];

    const foundCritical = this.results
      .flatMap((r) => r.issues)
      .filter((issue) => criticalIssues.some((ci) => issue.includes(ci)));

    if (foundCritical.length > 0) {
      console.log('\n🚨 CRITICAL ISSUES FOUND:');
      Array.from(new Set(foundCritical)).forEach((issue) => {
        console.log(`  • ${issue}`);
      });

      console.log('\n🔧 REQUIRED FIXES:');
      console.log('  1. Add settings:save handler that maps to settings:set');
      console.log(
        '  2. Fix settings:get handler to work without key parameter'
      );
      console.log('  3. OR update UI to use correct handler signatures');
    }

    // Recommendations
    console.log('\n📝 RECOMMENDATIONS:');
    if (foundCritical.length > 0) {
      console.log('  • Fix handler/UI mismatch for settings operations');
      console.log('  • Ensure all settings are stored as KG entities');
      console.log('  • Remove any remaining localStorage usage');
    } else {
      console.log('  • Settings are properly migrated to KG! 🎉');
    }

    console.log('\n' + '='.repeat(60));
  }
}

// Run validation
const validator = new SettingsKGValidator();
validator.validateSettings();

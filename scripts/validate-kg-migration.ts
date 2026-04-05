#!/usr/bin/env ts-node

/**
 * Validation Script: Knowledge Graph Migration
 *
 * This script validates that all UI screens and IPC handlers
 * are using the Knowledge Graph services instead of legacy services.
 */

import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

interface ValidationResult {
  component: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  issues: string[];
  kgCalls: string[];
  legacyCalls: string[];
}

class KGMigrationValidator {
  private results: ValidationResult[] = [];
  private rootDir: string;

  constructor() {
    this.rootDir = process.cwd();
  }

  /**
   * Check if a file contains legacy service calls
   */
  private checkForLegacyServices(filePath: string): {
    legacy: string[];
    kg: string[];
  } {
    const content = fs.readFileSync(filePath, 'utf-8');
    const legacy: string[] = [];
    const kg: string[] = [];

    // Legacy patterns to detect
    const legacyPatterns = [
      /ContactCoreService/g,
      /ContactDeduplicationService/g,
      /ContactOperationsService/g,
      /CompanyService(?!Facade)/g,
      /this\.contactCore/g,
      /this\.deduplication/g,
      /contact:create(?!.*streamlined)/g,
      /company:create(?!.*workflow)/g,
    ];

    // KG patterns to detect
    const kgPatterns = [
      /EntityService/g,
      /RelationshipService/g,
      /SearchService/g,
      /AIWorkflowService/g,
      /TransactionManager/g,
      /useUnifiedData/g,
      /useContacts/g,
      /useCompanies/g,
      /kg:/g,
      /workflow:/g,
    ];

    // Check for legacy patterns
    legacyPatterns.forEach((pattern) => {
      const matches = content.match(pattern);
      if (matches) {
        legacy.push(...matches.map((m) => `${pattern.source}: ${m}`));
      }
    });

    // Check for KG patterns
    kgPatterns.forEach((pattern) => {
      const matches = content.match(pattern);
      if (matches) {
        kg.push(...matches.map((m) => `${pattern.source}: ${m}`));
      }
    });

    return { legacy, kg };
  }

  /**
   * Validate UI components
   */
  public validateUIComponents(): void {
    console.log('🔍 Validating UI Components...\n');

    const uiPaths = [
      'src/renderer/src/pages/Dashboard.tsx',
      'src/renderer/src/pages/Contacts.tsx',
      'src/renderer/src/pages/Companies.tsx',
      'src/renderer/src/components/ContactList.tsx',
      'src/renderer/src/components/VirtualizedCompaniesTable.tsx',
    ];

    uiPaths.forEach((relativePath) => {
      const fullPath = path.join(this.rootDir, relativePath);
      if (fs.existsSync(fullPath)) {
        const { legacy, kg } = this.checkForLegacyServices(fullPath);

        this.results.push({
          component: relativePath,
          status: legacy.length > 0 ? 'FAIL' : kg.length > 0 ? 'PASS' : 'WARN',
          issues: legacy.length > 0 ? ['Contains legacy service calls'] : [],
          kgCalls: kg,
          legacyCalls: legacy,
        });
      } else {
        console.log(`⚠️  File not found: ${relativePath}`);
      }
    });
  }

  /**
   * Validate IPC handlers
   */
  public validateIPCHandlers(): void {
    console.log('🔍 Validating IPC Handlers...\n');

    const handlerPaths = [
      'src/electron/handlers/contactHandlers.ts',
      'src/electron/handlers/companyHandlers.ts',
      'src/electron/handlers/kg/entityHandlers.ts',
      'src/electron/handlers/kg/relationHandlers.ts',
      'src/electron/handlers/kg/workflowHandlers.ts',
      'src/electron/handlers/kg/searchHandlers.ts',
    ];

    handlerPaths.forEach((relativePath) => {
      const fullPath = path.join(this.rootDir, relativePath);
      if (fs.existsSync(fullPath)) {
        const { legacy, kg } = this.checkForLegacyServices(fullPath);

        this.results.push({
          component: relativePath,
          status: legacy.length > 0 ? 'FAIL' : kg.length > 0 ? 'PASS' : 'WARN',
          issues: legacy.length > 0 ? ['Contains legacy service calls'] : [],
          kgCalls: kg,
          legacyCalls: legacy,
        });
      } else {
        console.log(`⚠️  File not found: ${relativePath}`);
      }
    });
  }

  /**
   * Validate service layer
   */
  public validateServices(): void {
    console.log('🔍 Validating Service Layer...\n');

    const servicePaths = [
      'src/services/contact-simplified/ContactWorkflowOrchestrator.ts',
      'src/services/contact-simplified/ContactServiceFacade.ts',
      'src/services/company/CompanyWorkflowOrchestrator.ts',
      'src/services/company/CompanyServiceFacade.ts',
    ];

    servicePaths.forEach((relativePath) => {
      const fullPath = path.join(this.rootDir, relativePath);
      if (fs.existsSync(fullPath)) {
        const { legacy, kg } = this.checkForLegacyServices(fullPath);

        this.results.push({
          component: relativePath,
          status: legacy.length > 0 ? 'FAIL' : kg.length > 0 ? 'PASS' : 'WARN',
          issues: legacy.length > 0 ? ['Contains legacy service calls'] : [],
          kgCalls: kg,
          legacyCalls: legacy,
        });
      } else {
        console.log(`⚠️  File not found: ${relativePath}`);
      }
    });
  }

  /**
   * Check TypeScript compilation
   */
  public checkTypeScriptErrors(): void {
    console.log('🔍 Checking TypeScript Compilation...\n');

    try {
      const output = execSync('npm run typecheck 2>&1', { encoding: 'utf-8' });
      const errorCount = (output.match(/error TS/g) || []).length;

      this.results.push({
        component: 'TypeScript Compilation',
        status: errorCount === 0 ? 'PASS' : errorCount < 10 ? 'WARN' : 'FAIL',
        issues: errorCount > 0 ? [`${errorCount} TypeScript errors found`] : [],
        kgCalls: [],
        legacyCalls: [],
      });
    } catch (error) {
      // TypeScript errors will cause the command to fail
      const output = error.toString();
      const errorCount = (output.match(/error TS/g) || []).length;

      this.results.push({
        component: 'TypeScript Compilation',
        status: 'FAIL',
        issues: [`${errorCount} TypeScript errors found`],
        kgCalls: [],
        legacyCalls: [],
      });
    }
  }

  /**
   * Generate report
   */
  public generateReport(): void {
    console.log('\n' + '='.repeat(80));
    console.log('📊 KNOWLEDGE GRAPH MIGRATION VALIDATION REPORT');
    console.log('='.repeat(80) + '\n');

    const passed = this.results.filter((r) => r.status === 'PASS').length;
    const failed = this.results.filter((r) => r.status === 'FAIL').length;
    const warned = this.results.filter((r) => r.status === 'WARN').length;

    // Summary
    console.log('📈 Summary:');
    console.log(`  ✅ Passed: ${passed}`);
    console.log(`  ❌ Failed: ${failed}`);
    console.log(`  ⚠️  Warnings: ${warned}`);
    console.log(`  📊 Total: ${this.results.length}\n`);

    // Detailed results
    console.log('📋 Detailed Results:\n');

    this.results.forEach((result) => {
      const icon =
        result.status === 'PASS'
          ? '✅'
          : result.status === 'FAIL'
            ? '❌'
            : '⚠️';
      console.log(`${icon} ${result.component}`);

      if (result.kgCalls.length > 0) {
        console.log(`   KG Calls: ${result.kgCalls.length} found`);
      }

      if (result.legacyCalls.length > 0) {
        console.log(`   ⚠️  Legacy Calls: ${result.legacyCalls.length} found`);
        result.legacyCalls.slice(0, 3).forEach((call) => {
          console.log(`      - ${call}`);
        });
        if (result.legacyCalls.length > 3) {
          console.log(`      ... and ${result.legacyCalls.length - 3} more`);
        }
      }

      if (result.issues.length > 0) {
        result.issues.forEach((issue) => {
          console.log(`   ⚠️  ${issue}`);
        });
      }

      console.log('');
    });

    // Recommendations
    console.log('📝 Recommendations:\n');

    if (failed > 0) {
      console.log('1. Fix components with legacy service calls:');
      this.results
        .filter((r) => r.status === 'FAIL')
        .forEach((r) => console.log(`   - ${r.component}`));
      console.log('');
    }

    const tsErrors = this.results.find(
      (r) => r.component === 'TypeScript Compilation'
    );
    if (tsErrors && tsErrors.status !== 'PASS') {
      console.log('2. Resolve TypeScript compilation errors');
      console.log(`   Current: ${tsErrors.issues[0]}`);
      console.log('');
    }

    if (warned > 0) {
      console.log('3. Review components with warnings:');
      this.results
        .filter((r) => r.status === 'WARN')
        .forEach((r) => console.log(`   - ${r.component}`));
      console.log('');
    }

    // Overall status
    console.log('='.repeat(80));
    const overallStatus = failed === 0 ? 'READY' : 'NOT READY';
    const statusIcon = failed === 0 ? '✅' : '❌';
    console.log(
      `${statusIcon} Overall Status: ${overallStatus} for Knowledge Graph migration`
    );
    console.log('='.repeat(80));
  }

  /**
   * Run all validations
   */
  public run(): void {
    this.validateUIComponents();
    this.validateIPCHandlers();
    this.validateServices();
    this.checkTypeScriptErrors();
    this.generateReport();
  }
}

// Run the validator
const validator = new KGMigrationValidator();
validator.run();

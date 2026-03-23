#!/usr/bin/env node

/**
 * PersonalFlow Code Generator CLI
 *
 * Generate boilerplate code for services, entities, migrations, handlers, and tests
 *
 * Usage:
 *   npm run generate service <ServiceName>
 *   npm run generate entity <EntityType>
 *   npm run generate migration <description>
 *   npm run generate handler <handlerName>
 *   npm run generate test <filePath>
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const generators = {
  service: require('./generators/service-generator.cjs'),
  entity: require('./generators/entity-generator.cjs'),
  migration: require('./generators/migration-generator.cjs'),
  handler: require('./generators/handler-generator.cjs'),
  test: require('./generators/test-generator.cjs'),
};

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    showHelp();
    process.exit(0);
  }

  const [generatorType, ...generatorArgs] = args;

  if (!generators[generatorType]) {
    console.error(`❌ Unknown generator type: ${generatorType}`);
    console.error(`Available generators: ${Object.keys(generators).join(', ')}`);
    process.exit(1);
  }

  try {
    generators[generatorType](generatorArgs);
    console.log(`✅ Successfully generated ${generatorType}`);
  } catch (error) {
    console.error(`❌ Generation failed:`, error.message);
    process.exit(1);
  }
}

function showHelp() {
  console.log(`
PersonalFlow Code Generator CLI

Usage:
  npm run generate <type> [options]

Available Generators:

  service <ServiceName>
    Generate a new KG service with repository pattern
    Example: npm run generate service NotificationService

  entity <EntityType>
    Generate entity type, schema, and transformer
    Example: npm run generate entity Task

  migration <description>
    Generate database migration file
    Example: npm run generate migration add-task-entity

  handler <handlerName>
    Generate IPC handler with validation
    Example: npm run generate handler taskHandlers

  test <filePath>
    Generate test file for existing code
    Example: npm run generate test src/services/kg/TaskService.ts

Options:
  --help, -h    Show this help message

Examples:
  npm run generate service TaskService
  npm run generate entity Meeting
  npm run generate migration add-meeting-participants
  npm run generate handler meetingHandlers
  npm run generate test src/services/kg/TaskService.ts
`);
}

main();

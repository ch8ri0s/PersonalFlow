/**
 * Service Generator
 *
 * Generates a new Knowledge Graph service following PersonalFlow patterns
 */

const fs = require('fs');
const path = require('path');

function generateService(args) {
  if (args.length === 0) {
    throw new Error('Service name is required. Usage: npm run generate service <ServiceName>');
  }

  const serviceName = args[0];

  // Validate service name
  if (!serviceName.endsWith('Service')) {
    throw new Error('Service name must end with "Service"');
  }

  const fileName = serviceName;
  const servicePath = path.join(process.cwd(), 'src', 'services', 'kg', `${fileName}.ts`);

  if (fs.existsSync(servicePath)) {
    throw new Error(`Service already exists: ${servicePath}`);
  }

  const template = generateServiceTemplate(serviceName);

  fs.writeFileSync(servicePath, template, 'utf8');

  console.log(`✨ Created service: ${servicePath}`);
  console.log(`\nNext steps:`);
  console.log(`1. Implement service methods in ${fileName}.ts`);
  console.log(`2. Add service to src/services/index.ts`);
  console.log(`3. Generate IPC handlers: npm run generate handler ${serviceName.replace('Service', '')}Handlers`);
  console.log(`4. Generate tests: npm run generate test ${servicePath}`);
}

function generateServiceTemplate(serviceName) {
  const lowerServiceName = serviceName.charAt(0).toLowerCase() + serviceName.slice(1);

  return `/**
 * ${serviceName}
 *
 * ${serviceName.replace('Service', '')} operations for PersonalFlow CRM
 * Follows Knowledge Graph architecture patterns
 */

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import { RequestContext } from '../../types/RequestContext';
import type { Entity } from './EntityService';

// Import metrics and logging
import { trackKGOperation } from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';

/* global performance */

/**
 * ${serviceName.replace('Service', '')} options
 */
export interface ${serviceName.replace('Service', '')}Options {
  // Add your options here
  context?: RequestContext;
}

/**
 * ${serviceName.replace('Service', '')} result
 */
export interface ${serviceName.replace('Service', '')}Result {
  // Add your result fields here
  success: boolean;
}

/**
 * ${serviceName}
 */
export class ${serviceName} extends BaseService {
  constructor(db: DatabaseService) {
    super('${serviceName}', db);
  }

  /**
   * Initialize the service
   */
  async initialize(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        // Add initialization logic here
        return { success: true };
      },
      {
        service: this.serviceName,
        operation: 'initialize',
      }
    );
  }

  /**
   * Example operation
   */
  async performOperation(
    options: ${serviceName.replace('Service', '')}Options
  ): Promise<ServiceResult<${serviceName.replace('Service', '')}Result>> {
    const context = options.context || this.createDefaultContext('performOperation');

    // Log operation start
    logService.debug('Performing operation', context, {
      service: this.serviceName,
      operation: 'performOperation',
    });

    const startTime = performance.now();

    return safeExecute(
      async () => {
        // TODO: Implement your operation logic here

        const duration = performance.now() - startTime;

        // Track metrics
        trackKGOperation('custom', 'operation', duration);

        // Log success
        logService.info('Operation completed successfully', context, {
          service: this.serviceName,
          operation: 'performOperation',
          performance: { duration },
        });

        return {
          success: true,
          data: {
            success: true,
          },
        };
      },
      {
        service: this.serviceName,
        operation: 'performOperation',
        context,
      }
    );
  }

  /**
   * Create default request context
   */
  private createDefaultContext(operation: string): RequestContext {
    return {
      requestId: \`\${this.serviceName}:\${operation}:\${Date.now()}\`,
      correlationId: \`\${this.serviceName}:\${Date.now()}\`,
      userId: 'system',
      timestamp: new Date(),
    };
  }
}
`;
}

module.exports = generateService;

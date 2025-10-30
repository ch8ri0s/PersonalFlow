/**
 * IPC Handler Generator
 *
 * Generates IPC handlers with factory pattern and Zod validation
 */

const fs = require('fs');
const path = require('path');

function generateHandler(args) {
  if (args.length === 0) {
    throw new Error('Handler name is required. Usage: npm run generate handler <handlerName>');
  }

  const handlerName = args[0];

  // Validate handler name
  if (!handlerName.endsWith('Handlers')) {
    throw new Error('Handler name must end with "Handlers" (e.g., taskHandlers, meetingHandlers)');
  }

  const fileName = handlerName;
  const handlerPath = path.join(
    process.cwd(),
    'src',
    'electron',
    'handlers',
    'migrated',
    `${fileName}.ts`
  );

  if (fs.existsSync(handlerPath)) {
    throw new Error(`Handler already exists: ${handlerPath}`);
  }

  const template = generateHandlerTemplate(handlerName);

  // Ensure directory exists
  const dirPath = path.dirname(handlerPath);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }

  fs.writeFileSync(handlerPath, template, 'utf8');

  console.log(`✨ Created IPC handler: ${handlerPath}`);
  console.log(`\nNext steps:`);
  console.log(`1. Implement handler logic in ${fileName}.ts`);
  console.log(`2. Register handlers in src/electron/handlers/registerHandlers.ts`);
  console.log(`3. Add Zod schemas for request validation`);
  console.log(`4. Test handlers in renderer process`);
}

function generateHandlerTemplate(handlerName) {
  const prefix = handlerName.replace('Handlers', '').toLowerCase();
  const serviceName = handlerName.replace('Handlers', 'Service');

  return `/**
 * ${handlerName}
 *
 * IPC handlers for ${prefix} operations
 * Uses factory pattern for consistent error handling and validation
 */

import { z } from 'zod';
import { ipcHandlerFactory } from '../ipcHandlerFactory';
import type { RequestContext } from '../../types/RequestContext';

// TODO: Import your service
// import { ${serviceName} } from '../../services/kg/${serviceName}';

/**
 * Validation schemas
 */
const Create${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema = z.object({
  // Add your validation schema here
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
});

const Update${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
});

const Get${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema = z.object({
  id: z.string().uuid(),
});

const Delete${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema = z.object({
  id: z.string().uuid(),
});

/**
 * Register ${prefix} IPC handlers
 */
export function register${handlerName}(/* ${serviceName.toLowerCase()}: ${serviceName} */) {
  /**
   * Create ${prefix}
   */
  ipcHandlerFactory.register({
    channel: '${prefix}:create',
    schema: Create${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema,
    handler: async (params, _event, context: RequestContext) => {
      // TODO: Implement create logic
      // return ${serviceName.toLowerCase()}.create(params, context);

      return {
        success: true,
        data: {
          id: 'generated-id',
          ...params,
        },
      };
    },
  });

  /**
   * Get ${prefix} by ID
   */
  ipcHandlerFactory.register({
    channel: '${prefix}:get',
    schema: Get${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema,
    handler: async (params, _event, context: RequestContext) => {
      // TODO: Implement get logic
      // return ${serviceName.toLowerCase()}.getById(params.id, context);

      return {
        success: true,
        data: {
          id: params.id,
          name: 'Example',
        },
      };
    },
  });

  /**
   * Update ${prefix}
   */
  ipcHandlerFactory.register({
    channel: '${prefix}:update',
    schema: Update${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema,
    handler: async (params, _event, context: RequestContext) => {
      // TODO: Implement update logic
      // return ${serviceName.toLowerCase()}.update(params.id, params, context);

      return {
        success: true,
        data: params,
      };
    },
  });

  /**
   * Delete ${prefix}
   */
  ipcHandlerFactory.register({
    channel: '${prefix}:delete',
    schema: Delete${prefix.charAt(0).toUpperCase() + prefix.slice(1)}Schema,
    handler: async (params, _event, context: RequestContext) => {
      // TODO: Implement delete logic
      // return ${serviceName.toLowerCase()}.delete(params.id, context);

      return {
        success: true,
        data: { deleted: true, id: params.id },
      };
    },
  });

  /**
   * List all ${prefix}s
   */
  ipcHandlerFactory.register({
    channel: '${prefix}:list',
    handler: async (_params, _event, context: RequestContext) => {
      // TODO: Implement list logic
      // return ${serviceName.toLowerCase()}.list(context);

      return {
        success: true,
        data: [],
      };
    },
  });
}
`;
}

module.exports = generateHandler;

/**
 * Test Generator
 *
 * Generates Vitest test files for existing code
 */

const fs = require('fs');
const path = require('path');

function generateTest(args) {
  if (args.length === 0) {
    throw new Error('File path is required. Usage: npm run generate test <filePath>');
  }

  const filePath = args[0];
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), filePath);

  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${fullPath}`);
  }

  const ext = path.extname(fullPath);
  if (!['.ts', '.tsx', '.js', '.jsx'].includes(ext)) {
    throw new Error('File must be a TypeScript or JavaScript file');
  }

  const testPath = fullPath.replace(/\.(ts|tsx|js|jsx)$/, '.test$&');

  if (fs.existsSync(testPath)) {
    throw new Error(`Test file already exists: ${testPath}`);
  }

  const template = generateTestTemplate(fullPath, filePath);

  fs.writeFileSync(testPath, template, 'utf8');

  console.log(`✨ Created test file: ${testPath}`);
  console.log(`\nNext steps:`);
  console.log(`1. Implement test cases in ${path.basename(testPath)}`);
  console.log(`2. Run tests: npm test ${testPath}`);
  console.log(`3. Add edge cases and error scenarios`);
  console.log(`4. Aim for >90% code coverage`);
}

function generateTestTemplate(fullPath, originalPath) {
  const fileName = path.basename(fullPath, path.extname(fullPath));
  const relativePath = path.relative(path.dirname(fullPath), fullPath);
  const importPath = relativePath.replace(/\\/g, '/').replace(/\.(ts|tsx|js|jsx)$/, '');

  // Try to detect if it's a service file
  const isService = fullPath.includes('services') && fileName.endsWith('Service');
  const isComponent = fullPath.includes('components') || path.extname(fullPath) === '.tsx';

  let template = `/**
 * Tests for ${fileName}
 *
 * Generated test file - please implement test cases
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
`;

  if (isService) {
    template += `import { ${fileName} } from './${fileName}';
import { createTestDatabase, cleanupTestDatabase } from '../../../tests/utils/testHelpers';
import type { DatabaseService } from '../../types/services';

describe('${fileName}', () => {
  let service: ${fileName};
  let db: DatabaseService;

  beforeEach(async () => {
    db = createTestDatabase();
    service = new ${fileName}(db);
    await service.initialize();
  });

  afterEach(() => {
    cleanupTestDatabase(db);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      const result = await service.initialize();
      expect(result.success).toBe(true);
    });
  });

  describe('core operations', () => {
    it('should perform basic operations', async () => {
      // TODO: Implement test
      expect(service).toBeDefined();
    });

    it('should handle errors gracefully', async () => {
      // TODO: Implement error handling test
    });

    it('should validate input parameters', async () => {
      // TODO: Implement validation test
    });
  });

  describe('edge cases', () => {
    it('should handle empty input', async () => {
      // TODO: Implement edge case test
    });

    it('should handle concurrent operations', async () => {
      // TODO: Implement concurrency test
    });
  });

  describe('performance', () => {
    it('should complete operations within acceptable time', async () => {
      // TODO: Implement performance test
    });
  });
});
`;
  } else if (isComponent) {
    template += `import { render, screen } from '@testing-library/react';
import { ${fileName} } from './${fileName}';

describe('${fileName}', () => {
  it('should render without crashing', () => {
    render(<${fileName} />);
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('should display content correctly', () => {
    // TODO: Implement test
  });

  it('should handle user interactions', () => {
    // TODO: Implement interaction test
  });

  it('should handle prop changes', () => {
    // TODO: Implement props test
  });
});
`;
  } else {
    template += `import { ${fileName} } from './${fileName}';

describe('${fileName}', () => {
  beforeEach(() => {
    // Setup test environment
  });

  afterEach(() => {
    // Cleanup test environment
  });

  describe('basic functionality', () => {
    it('should work as expected', () => {
      // TODO: Implement test
      expect(true).toBe(true);
    });
  });

  describe('error handling', () => {
    it('should handle errors gracefully', () => {
      // TODO: Implement error test
    });
  });

  describe('edge cases', () => {
    it('should handle edge cases', () => {
      // TODO: Implement edge case test
    });
  });
});
`;
  }

  return template;
}

module.exports = generateTest;

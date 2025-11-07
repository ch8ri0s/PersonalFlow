/**
 * Unit tests for Error Sanitization utilities
 * Tests production error message sanitization and safe error context extraction
 */

import { describe, it, expect } from 'vitest'
import {
  sanitizeErrorForDisplay,
  sanitizeComponentStack,
  hashErrorForReporting,
  getSafeErrorContext,
  isSafeToDisplay
} from '../../../src/utils/security/errorSanitization'

describe('errorSanitization', () => {
  describe('sanitizeErrorForDisplay', () => {
    it('should show full error in development', () => {
      const error = new Error('Test error with details')
      const result = sanitizeErrorForDisplay(error, false)
      expect(result).toBe('Test error with details')
    })

    it('should remove file paths in production', () => {
      const error = new Error('/app/src/component.ts:42: undefined')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).not.toContain('/app/src/component.ts')
      expect(result).not.toContain(':42')
    })

    it('should remove Windows file paths', () => {
      const error = new Error('C:\\Users\\App\\src\\file.ts: error')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).not.toContain('C:\\Users')
    })

    it('should map common errors to user-friendly messages', () => {
      const error = new Error('Cannot read property "foo" of undefined')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).toBe('An unexpected data error occurred')
    })

    it('should map TypeError to generic message', () => {
      const error = new TypeError('Some technical error')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).toBe('An unexpected error occurred')
    })

    it('should map network errors', () => {
      const error = new Error('Failed to fetch from server')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).toBe('Unable to connect to the server. Please check your connection.')
    })

    it('should handle null/undefined errors', () => {
      const result1 = sanitizeErrorForDisplay(null as any, true)
      const result2 = sanitizeErrorForDisplay(undefined as any, true)
      expect(result1).toBe('An unexpected error occurred')
      expect(result2).toBe('An unexpected error occurred')
    })

    it('should use generic message for overly technical errors', () => {
      const error = new Error('Uncaught Promise rejection with long technical details...')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).toBe('An unexpected error occurred. Please try again.')
    })

    it('should remove node_modules references', () => {
      const error = new Error('Error in node_modules/package/index.js')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).not.toContain('node_modules')
    })

    it('should remove line and column numbers', () => {
      const error = new Error('Error at line 42:15')
      const result = sanitizeErrorForDisplay(error, true)
      expect(result).not.toContain(':42:15')
    })
  })

  describe('sanitizeComponentStack', () => {
    it('should show full stack in development', () => {
      const stack = 'at Component (/app/src/App.tsx:42)\nat Parent (/app/src/Parent.tsx:10)'
      const result = sanitizeComponentStack(stack, false)
      expect(result).toContain('at Component')
      expect(result).toContain('at Parent')
    })

    it('should remove file paths in production', () => {
      const stack = 'at Component (/app/src/App.tsx:42)'
      const result = sanitizeComponentStack(stack, true)
      expect(result).not.toContain('/app/src/App.tsx')
    })

    it('should keep component hierarchy in production', () => {
      const stack = 'at Component (/app/src/App.tsx:42)'
      const result = sanitizeComponentStack(stack, true)
      expect(result).toContain('at Component')
    })

    it('should handle empty stack', () => {
      expect(sanitizeComponentStack('', true)).toBe('')
      expect(sanitizeComponentStack(null as any, true)).toBe('')
    })

    it('should remove line numbers', () => {
      const stack = 'at Component:42:15'
      const result = sanitizeComponentStack(stack, true)
      expect(result).not.toContain(':42:15')
    })
  })

  describe('hashErrorForReporting', () => {
    it('should create consistent hash for same error', () => {
      const error1 = new Error('Connection failed')
      const error2 = new Error('Connection failed')
      expect(hashErrorForReporting(error1)).toBe(hashErrorForReporting(error2))
    })

    it('should create different hashes for different errors', () => {
      const error1 = new Error('Connection failed')
      const error2 = new Error('Database error')
      expect(hashErrorForReporting(error1)).not.toBe(hashErrorForReporting(error2))
    })

    it('should normalize numbers in error messages', () => {
      const error1 = new Error('Failed at attempt 123')
      const error2 = new Error('Failed at attempt 456')
      // Should produce same hash since numbers are normalized to 'N'
      expect(hashErrorForReporting(error1)).toBe(hashErrorForReporting(error2))
    })

    it('should normalize UUIDs', () => {
      const error1 = new Error('Entity 550e8400-e29b-41d4-a716-446655440000 not found')
      const error2 = new Error('Entity 660f9500-f30c-52e5-b827-557766551111 not found')
      // Should produce same hash since UUIDs are normalized to 'UUID'
      const hash1 = hashErrorForReporting(error1)
      const hash2 = hashErrorForReporting(error2)
      expect(hash1).toBe(hash2)
      // Verify the normalization is actually happening
      expect(hash1).toBeTruthy()
    })

    it('should normalize email addresses', () => {
      const error1 = new Error('Invalid email: user@example.com')
      const error2 = new Error('Invalid email: other@test.com')
      // Should produce same hash since emails are normalized
      expect(hashErrorForReporting(error1)).toBe(hashErrorForReporting(error2))
    })

    it('should handle null/undefined errors', () => {
      expect(hashErrorForReporting(null as any)).toBe('')
      expect(hashErrorForReporting(undefined as any)).toBe('')
    })

    it('should include error name in hash', () => {
      const error1 = new TypeError('Type error')
      const error2 = new ReferenceError('Type error')
      expect(hashErrorForReporting(error1)).not.toBe(hashErrorForReporting(error2))
    })
  })

  describe('getSafeErrorContext', () => {
    it('should extract basic error context', () => {
      const error = new Error('Test error')
      const context = getSafeErrorContext(error)

      expect(context).toHaveProperty('errorType', 'Error')
      expect(context).toHaveProperty('message')
      expect(context).toHaveProperty('hash')
      expect(context).toHaveProperty('timestamp')
    })

    it('should sanitize error message', () => {
      const error = new Error('/app/src/file.ts:42: error')
      const context = getSafeErrorContext(error)

      expect(context.message).not.toContain('/app/src/file.ts')
    })

    it('should include component hierarchy when provided', () => {
      const error = new Error('Test error')
      const errorInfo = {
        componentStack: 'at Component\nat Parent\nat App'
      }
      const context = getSafeErrorContext(error, errorInfo)

      expect(context).toHaveProperty('componentHierarchy')
      expect(context.componentHierarchy).toContain('Component')
    })

    it('should limit component hierarchy to 5 components', () => {
      const error = new Error('Test error')
      const errorInfo = {
        componentStack: 'at C1\nat C2\nat C3\nat C4\nat C5\nat C6\nat C7'
      }
      const context = getSafeErrorContext(error, errorInfo)

      const components = context.componentHierarchy.split(' > ')
      expect(components.length).toBeLessThanOrEqual(5)
    })

    it('should handle error without errorInfo', () => {
      const error = new Error('Test error')
      const context = getSafeErrorContext(error)

      expect(context).not.toHaveProperty('componentHierarchy')
    })

    it('should include error hash', () => {
      const error = new Error('Test error')
      const context = getSafeErrorContext(error)

      expect(context.hash).toBeTruthy()
      expect(typeof context.hash).toBe('string')
    })
  })

  describe('isSafeToDisplay', () => {
    it('should allow safe error messages', () => {
      const error = new Error('Connection failed')
      expect(isSafeToDisplay(error)).toBe(true)
    })

    it('should block errors containing password', () => {
      const error = new Error('Invalid password provided')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should block errors containing token', () => {
      const error = new Error('Token expired')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should block errors containing api key', () => {
      const error = new Error('API key invalid')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should block errors containing secret', () => {
      const error = new Error('Secret not found')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should block errors containing credential', () => {
      const error = new Error('Invalid credentials')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should block errors containing bearer token', () => {
      const error = new Error('Bearer token missing')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should be case insensitive', () => {
      const error = new Error('PASSWORD is wrong')
      expect(isSafeToDisplay(error)).toBe(false)
    })

    it('should handle null/undefined errors', () => {
      expect(isSafeToDisplay(null as any)).toBe(false)
      expect(isSafeToDisplay(undefined as any)).toBe(false)
    })

    it('should allow errors with safe technical terms', () => {
      const error = new Error('Cannot read property of undefined')
      expect(isSafeToDisplay(error)).toBe(true)
    })
  })
})

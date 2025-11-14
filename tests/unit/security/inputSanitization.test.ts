/**
 * Unit tests for Input Sanitization utilities
 * Tests XSS prevention, SQL injection protection, and input validation
 */

import { describe, it, expect } from 'vitest'
import {
  sanitizeHTML,
  sanitizeSQL,
  validateUUID,
  sanitizeFilePath,
  escapeRegExp,
  isValidURL,
  sanitizeEmail,
  sanitizePhone,
  sanitizeLogMessage,
  truncateString,
  hashString
} from '../../../src/utils/security/inputSanitization'

describe('inputSanitization', () => {
  describe('sanitizeHTML', () => {
    it('should remove script tags', () => {
      const input = '<p>Hello</p><script>alert("xss")</script>'
      const result = sanitizeHTML(input)
      expect(result).toBe('<p>Hello</p>')
      expect(result).not.toContain('<script>')
    })

    it('should remove event handlers', () => {
      const input = '<div onclick="malicious()">Click me</div>'
      const result = sanitizeHTML(input)
      expect(result).not.toContain('onclick')
    })

    it('should remove javascript: protocol', () => {
      const input = '<a href="javascript:alert(1)">Link</a>'
      const result = sanitizeHTML(input)
      expect(result).not.toContain('javascript:')
    })

    it('should remove data URIs', () => {
      const input = '<img src="data:text/html,<script>alert(1)</script>">'
      const result = sanitizeHTML(input)
      expect(result).not.toContain('data:text/html')
    })

    it('should handle empty input', () => {
      expect(sanitizeHTML('')).toBe('')
      expect(sanitizeHTML(null as any)).toBe('')
      expect(sanitizeHTML(undefined as any)).toBe('')
    })

    it('should preserve safe HTML', () => {
      const input = '<p class="text">Hello <strong>World</strong></p>'
      const result = sanitizeHTML(input)
      expect(result).toContain('<p')
      expect(result).toContain('<strong>')
    })

    it('should handle multiple script tags', () => {
      const input = '<script>1</script><p>Safe</p><script>2</script>'
      const result = sanitizeHTML(input)
      expect(result).toBe('<p>Safe</p>')
    })

    it('should remove onerror handlers', () => {
      const input = '<img src="x" onerror="alert(1)">'
      const result = sanitizeHTML(input)
      expect(result).not.toContain('onerror')
    })
  })

  describe('sanitizeSQL', () => {
    it('should escape single quotes', () => {
      const input = "O'Reilly"
      const result = sanitizeSQL(input)
      expect(result).toBe("O''Reilly")
    })

    it('should handle multiple quotes', () => {
      const input = "It's a nice day's work"
      const result = sanitizeSQL(input)
      expect(result).toBe("It''s a nice day''s work")
    })

    it('should handle empty input', () => {
      expect(sanitizeSQL('')).toBe('')
      expect(sanitizeSQL(null as any)).toBe('')
    })

    it('should not modify string without quotes', () => {
      const input = 'Normal text'
      const result = sanitizeSQL(input)
      expect(result).toBe('Normal text')
    })
  })

  describe('validateUUID', () => {
    it('should validate correct UUID v4', () => {
      const validUUID = '550e8400-e29b-41d4-a716-446655440000'
      expect(validateUUID(validUUID)).toBe(true)
    })

    it('should reject invalid UUIDs', () => {
      expect(validateUUID('not-a-uuid')).toBe(false)
      expect(validateUUID('123')).toBe(false)
      expect(validateUUID('')).toBe(false)
    })

    it('should reject UUIDs with wrong version', () => {
      const uuidV1 = '550e8400-e29b-11d4-a716-446655440000' // version 1
      expect(validateUUID(uuidV1)).toBe(false)
    })

    it('should handle null and undefined', () => {
      expect(validateUUID(null as any)).toBe(false)
      expect(validateUUID(undefined as any)).toBe(false)
    })

    it('should be case insensitive', () => {
      const upperUUID = '550E8400-E29B-41D4-A716-446655440000'
      expect(validateUUID(upperUUID)).toBe(true)
    })
  })

  describe('sanitizeFilePath', () => {
    it('should remove directory traversal attempts', () => {
      const input = '../../../etc/passwd'
      const result = sanitizeFilePath(input)
      expect(result).toBe('etc/passwd')
      expect(result).not.toContain('..')
    })

    it('should remove leading slashes', () => {
      const input = '/absolute/path/file.txt'
      const result = sanitizeFilePath(input)
      expect(result).toBe('absolute/path/file.txt')
    })

    it('should remove null bytes', () => {
      const input = 'file\0name.txt'
      const result = sanitizeFilePath(input)
      expect(result).toBe('filename.txt')
    })

    it('should normalize multiple slashes', () => {
      const input = 'path///to////file.txt'
      const result = sanitizeFilePath(input)
      expect(result).toBe('path/to/file.txt')
    })

    it('should handle empty input', () => {
      expect(sanitizeFilePath('')).toBe('')
    })

    it('should handle complex traversal attempts', () => {
      const input = '../.././../../etc/passwd'
      const result = sanitizeFilePath(input)
      expect(result).not.toContain('..')
    })
  })

  describe('escapeRegExp', () => {
    it('should escape regex special characters', () => {
      const input = 'example.com'
      const result = escapeRegExp(input)
      expect(result).toBe('example\\.com')
    })

    it('should escape all special chars', () => {
      const input = '.*+?^${}()|[]\\'
      const result = escapeRegExp(input)
      expect(result).toContain('\\.')
      expect(result).toContain('\\*')
      expect(result).toContain('\\+')
    })

    it('should handle empty input', () => {
      expect(escapeRegExp('')).toBe('')
    })

    it('should not modify normal strings', () => {
      const input = 'normal text'
      const result = escapeRegExp(input)
      expect(result).toBe('normal text')
    })
  })

  describe('isValidURL', () => {
    it('should validate HTTPS URLs', () => {
      expect(isValidURL('https://example.com')).toBe(true)
    })

    it('should validate HTTP URLs', () => {
      expect(isValidURL('http://example.com')).toBe(true)
    })

    it('should reject javascript protocol', () => {
      expect(isValidURL('javascript:alert(1)')).toBe(false)
    })

    it('should reject data URIs', () => {
      expect(isValidURL('data:text/html,<script>alert(1)</script>')).toBe(false)
    })

    it('should reject file protocol by default', () => {
      expect(isValidURL('file:///etc/passwd')).toBe(false)
    })

    it('should allow custom protocols', () => {
      expect(isValidURL('ftp://example.com', ['ftp'])).toBe(true)
      expect(isValidURL('http://example.com', ['ftp'])).toBe(false)
    })

    it('should handle malformed URLs', () => {
      expect(isValidURL('not a url')).toBe(false)
      expect(isValidURL('')).toBe(false)
    })

    it('should require hostname', () => {
      expect(isValidURL('http://')).toBe(false)
    })
  })

  describe('sanitizeEmail', () => {
    it('should validate correct email', () => {
      const result = sanitizeEmail('user@example.com')
      expect(result).toBe('user@example.com')
    })

    it('should remove HTML tags from email', () => {
      const result = sanitizeEmail('user<script>@example.com')
      expect(result).toBe('')
    })

    it('should reject invalid emails', () => {
      expect(sanitizeEmail('not-an-email')).toBe('')
      expect(sanitizeEmail('@example.com')).toBe('')
      expect(sanitizeEmail('user@')).toBe('')
    })

    it('should convert to lowercase', () => {
      const result = sanitizeEmail('USER@EXAMPLE.COM')
      expect(result).toBe('user@example.com')
    })

    it('should reject emails with dangerous characters', () => {
      expect(sanitizeEmail('user<@example.com')).toBe('')
      expect(sanitizeEmail('user>@example.com')).toBe('')
      expect(sanitizeEmail('user"@example.com')).toBe('')
    })

    it('should handle empty input', () => {
      expect(sanitizeEmail('')).toBe('')
    })
  })

  describe('sanitizePhone', () => {
    it('should preserve valid phone characters', () => {
      const result = sanitizePhone('+1 (555) 123-4567')
      expect(result).toBe('+1 (555) 123-4567')
    })

    it('should remove HTML tags', () => {
      const result = sanitizePhone('+1<script>555</script>')
      // Script tags and their content are removed by sanitizeHTML
      expect(result).toBe('+1')
    })

    it('should remove invalid characters', () => {
      const result = sanitizePhone('+1-555-ABC-DEFG')
      expect(result).toBe('+1-555--')
    })

    it('should handle empty input', () => {
      expect(sanitizePhone('')).toBe('')
    })
  })

  describe('sanitizeLogMessage', () => {
    it('should redact tokens', () => {
      const result = sanitizeLogMessage('Error: token=abc123 failed')
      expect(result).toContain('token=[REDACTED]')
      expect(result).not.toContain('abc123')
    })

    it('should redact passwords', () => {
      const result = sanitizeLogMessage('password=secret123')
      expect(result).toContain('password=[REDACTED]')
      expect(result).not.toContain('secret123')
    })

    it('should redact API keys', () => {
      const result = sanitizeLogMessage('api_key=sk_test_123')
      expect(result).toContain('api_key=[REDACTED]')
      expect(result).not.toContain('sk_test_123')
    })

    it('should redact bearer tokens', () => {
      const result = sanitizeLogMessage('authorization: bearer abc123def')
      expect(result).toContain('authorization: bearer [REDACTED]')
    })

    it('should handle multiple sensitive values', () => {
      const result = sanitizeLogMessage('token=abc password=xyz secret=123')
      expect(result).toContain('token=[REDACTED]')
      expect(result).toContain('password=[REDACTED]')
      expect(result).toContain('secret=[REDACTED]')
    })

    it('should not modify safe messages', () => {
      const result = sanitizeLogMessage('User logged in successfully')
      expect(result).toBe('User logged in successfully')
    })
  })

  describe('truncateString', () => {
    it('should truncate long strings', () => {
      const result = truncateString('Very long text here', 10)
      expect(result).toBe('Very lo...')
      expect(result.length).toBe(10)
    })

    it('should not truncate short strings', () => {
      const result = truncateString('Short', 10)
      expect(result).toBe('Short')
    })

    it('should use custom suffix', () => {
      const result = truncateString('Long text', 6, '…')
      expect(result).toBe('Long …')
    })

    it('should handle empty input', () => {
      expect(truncateString('', 10)).toBe('')
    })

    it('should handle zero length', () => {
      const result = truncateString('text', 0)
      expect(result).toBe('...')
    })
  })

  describe('hashString', () => {
    it('should create consistent hash', () => {
      const hash1 = hashString('test message')
      const hash2 = hashString('test message')
      expect(hash1).toBe(hash2)
    })

    it('should create different hashes for different inputs', () => {
      const hash1 = hashString('message 1')
      const hash2 = hashString('message 2')
      expect(hash1).not.toBe(hash2)
    })

    it('should handle empty input', () => {
      expect(hashString('')).toBe('')
    })

    it('should create valid base36 string', () => {
      const result = hashString('test')
      expect(result).toMatch(/^[0-9a-z]+$/)
    })
  })
})

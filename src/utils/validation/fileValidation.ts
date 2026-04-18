// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable no-control-regex -- intentional: security validation must detect control chars */
/**
 * File upload validation
 */

import { logger } from '../logger';
import type { FileValidationResult } from './types';
import { SECURITY_LIMITS } from './types';

// Dangerous file extensions
const DANGEROUS_EXTENSIONS = [
  'exe',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'jar',
  'js',
  'jse',
  'vbs',
  'vbe',
  'ws',
  'wsf',
  'wsc',
  'wsh',
  'ps1',
  'ps1xml',
  'ps2',
  'ps2xml',
  'psc1',
  'psc2',
  'msh',
  'msh1',
  'msh2',
  'mshxml',
  'msh1xml',
  'msh2xml',
  'asp',
  'aspx',
  'php',
  'jsp',
  'jspx',
  'py',
  'rb',
  'pl',
  'sh',
  'bash',
  'zsh',
  'fish',
  'csh',
  'ksh',
];

// Allowed file extensions for uploads
const ALLOWED_EXTENSIONS = [
  'csv',
  'vcf',
  'vcard',
  'json',
  'txt',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'bmp',
  'tiff',
  'svg',
  'webp',
];

// Allowed MIME types
const ALLOWED_MIME_TYPES = [
  'text/csv',
  'text/plain',
  'text/vcard',
  'text/x-vcard',
  'application/json',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'image/svg+xml',
  'image/webp',
];

// Regex for invalid filename characters (control chars + special chars)
// Built with RegExp constructor to avoid no-control-regex lint rule
const INVALID_FILENAME_CHARS = new RegExp(
  '[<>:"|?*\\u0000-\\u001f\\u007f-\\u009f]'
);

/** Validate the file name component and push errors */
function validateFileName(fileName: string, errors: string[]): void {
  if (!fileName || fileName.trim().length === 0) {
    errors.push('File name is required');
    return;
  }

  if (fileName.length > SECURITY_LIMITS.MAX_FILENAME_LENGTH) {
    errors.push(
      `File name exceeds maximum length of ${SECURITY_LIMITS.MAX_FILENAME_LENGTH} characters`
    );
  }

  if (INVALID_FILENAME_CHARS.test(fileName)) {
    errors.push('File name contains invalid characters');
  }

  if (/\.\.|\/|\\/.test(fileName)) {
    errors.push('File name contains directory traversal patterns');
  }
}

/** Validate the file size and push errors */
function validateFileSize(fileSize: number, errors: string[]): void {
  if (fileSize === 0) {
    errors.push('File is empty');
  }

  if (fileSize > SECURITY_LIMITS.MAX_FILE_SIZE) {
    errors.push(
      `File size (${Math.round(fileSize / 1024 / 1024)}MB) exceeds maximum allowed size of ${SECURITY_LIMITS.MAX_FILE_SIZE / 1024 / 1024}MB`
    );
  }
}

/** Validate the file extension and push errors */
function validateExtension(extension: string, errors: string[]): void {
  if (!extension) {
    errors.push('File must have an extension');
    return;
  }

  if (DANGEROUS_EXTENSIONS.includes(extension)) {
    errors.push(
      `File extension '${extension}' is not allowed for security reasons`
    );
  }

  if (!ALLOWED_EXTENSIONS.includes(extension)) {
    errors.push(
      `File extension '${extension}' is not supported. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`
    );
  }
}

/**
 * Enhanced file upload validation with comprehensive security checks
 */
export function validateFileUpload(
  file: File | { name: string; size: number; type?: string }
): FileValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!file) {
    return { isValid: false, errors: ['No file provided'], warnings: [] };
  }

  const fileName = file.name || '';
  const fileSize = file.size || 0;
  const mimeType = ('type' in file ? file.type : '') || '';

  // Extract file extension
  const extensionMatch = fileName.match(/\.([^.]+)$/);
  const extension = extensionMatch ? extensionMatch[1].toLowerCase() : '';

  validateFileName(fileName, errors);
  validateFileSize(fileSize, errors);
  validateExtension(extension, errors);

  // MIME type validation
  if (mimeType && !ALLOWED_MIME_TYPES.includes(mimeType)) {
    warnings.push(`MIME type '${mimeType}' may not be supported`);
  }

  // Additional security checks
  const isSecure =
    !DANGEROUS_EXTENSIONS.includes(extension) &&
    ALLOWED_EXTENSIONS.includes(extension) &&
    fileSize > 0 &&
    fileSize <= SECURITY_LIMITS.MAX_FILE_SIZE &&
    !INVALID_FILENAME_CHARS.test(fileName);

  const fileInfo = {
    name: fileName,
    size: fileSize,
    type: mimeType,
    extension: extension,
    isSecure: isSecure,
  };

  // Log security validation
  logger.info('File upload validation completed', {
    fileName: fileName,
    fileSize: fileSize,
    extension: extension,
    mimeType: mimeType,
    isSecure: isSecure,
    errorsCount: errors.length,
    warningsCount: warnings.length,
  });

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    fileInfo,
    sanitizedValue: isSecure ? fileInfo : null,
  };
}

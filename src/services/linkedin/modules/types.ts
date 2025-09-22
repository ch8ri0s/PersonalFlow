/**
 * LinkedIn Module Type Definitions
 *
 * Shared types and interfaces for LinkedIn scraping functionality
 */

import { BrowserWindow } from 'electron';

/**
 * LinkedIn credentials structure
 */
export interface LinkedInCredentials {
  email: string;
  password: string;
  lastValidated?: string;
}

/**
 * Scraped LinkedIn profile data
 */
export interface ScrapedProfile {
  profileUrl?: string;
  company?: { name: string };
  headline?: string;
  location?: { name: string };
  industry?: string;
  email?: string;
  phone?: string;
  firstName: string;
  lastName: string;
  about?: string;
  experience?: Experience[];
  education?: Education[];
  skills?: string[];
  connections?: number;
  profilePicture?: string;
  backgroundImage?: string;
  certifications?: Certification[];
  languages?: Language[];
  publications?: Publication[];
  projects?: Project[];
  recommendations?: number;
}

/**
 * Work experience entry
 */
export interface Experience {
  title: string;
  company: string;
  companyUrl?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  isCurrent?: boolean;
}

/**
 * Education entry
 */
export interface Education {
  school: string;
  degree?: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
  grade?: string;
  activities?: string;
  description?: string;
}

/**
 * Certification entry
 */
export interface Certification {
  name: string;
  issuingOrganization: string;
  issueDate?: string;
  expirationDate?: string;
  credentialId?: string;
  credentialUrl?: string;
}

/**
 * Language proficiency
 */
export interface Language {
  name: string;
  proficiency?: string;
}

/**
 * Publication entry
 */
export interface Publication {
  title: string;
  publisher?: string;
  publicationDate?: string;
  authors?: string[];
  url?: string;
  description?: string;
}

/**
 * Project entry
 */
export interface Project {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  url?: string;
  contributors?: string[];
}

/**
 * Company information
 */
export interface CompanyInfo {
  name: string;
  url: string;
  industry?: string;
  size?: string;
  headquarters?: string;
  type?: string;
  founded?: number;
  specialties?: string[];
  description?: string;
  website?: string;
  employees?: {
    total?: number;
    onLinkedIn?: number;
  };
}

/**
 * Connection information
 */
export interface Connection {
  name: string;
  profileUrl: string;
  headline?: string;
  location?: string;
  mutualConnections?: number;
  connectionDegree?: '1st' | '2nd' | '3rd' | '3rd+';
}

/**
 * Search results
 */
export interface SearchResult {
  profiles: ScrapedProfile[];
  companies?: CompanyInfo[];
  totalResults?: number;
  nextPageUrl?: string;
}

/**
 * Scraping options
 */
export interface ScrapingOptions {
  useCache?: boolean;
  cacheExpiry?: number; // In milliseconds
  maxRetries?: number;
  retryDelay?: number; // In milliseconds
  waitForSelector?: string;
  timeout?: number; // In milliseconds
  debug?: boolean;
  headless?: boolean;
}

/**
 * Rate limiting configuration
 */
export interface RateLimitConfig {
  maxRequestsPerMinute?: number;
  maxRequestsPerHour?: number;
  maxRequestsPerDay?: number;
  backoffMultiplier?: number;
  maxBackoffDelay?: number; // In milliseconds
}

/**
 * Authentication state
 */
export interface AuthState {
  isLoggedIn: boolean;
  lastLoginAttempt?: Date;
  lastSuccessfulLogin?: Date;
  requires2FA?: boolean;
  sessionValid?: boolean;
  cookies?: any[];
}

/**
 * Browser manager state
 */
export interface BrowserState {
  browser: BrowserWindow | null;
  userAgent: string;
  isVisible: boolean;
  isDebugMode: boolean;
}

/**
 * Error types
 */
export enum LinkedInErrorType {
  AUTH_FAILED = 'AUTH_FAILED',
  RATE_LIMITED = 'RATE_LIMITED',
  PROFILE_NOT_FOUND = 'PROFILE_NOT_FOUND',
  NETWORK_ERROR = 'NETWORK_ERROR',
  PARSING_ERROR = 'PARSING_ERROR',
  TWO_FA_REQUIRED = 'TWO_FA_REQUIRED',
  SESSION_EXPIRED = 'SESSION_EXPIRED',
  BROWSER_ERROR = 'BROWSER_ERROR',
  TIMEOUT_ERROR = 'TIMEOUT_ERROR',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR'
}

/**
 * LinkedIn error with context
 */
export class LinkedInError extends Error {
  constructor(
    public type: LinkedInErrorType,
    message: string,
    public context?: any
  ) {
    super(message);
    this.name = 'LinkedInError';
  }
}

/**
 * Module status for monitoring
 */
export interface ModuleStatus {
  name: string;
  initialized: boolean;
  healthy: boolean;
  lastError?: Error;
  metrics?: {
    requestsProcessed?: number;
    requestsFailed?: number;
    averageResponseTime?: number;
    lastRequestTime?: Date;
  };
}

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG = {
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  rateLimits: {
    maxRequestsPerMinute: 10,
    maxRequestsPerHour: 200,
    maxRequestsPerDay: 1000,
    backoffMultiplier: 2,
    maxBackoffDelay: 60000
  },
  scraping: {
    timeout: 30000,
    maxRetries: 3,
    retryDelay: 2000,
    cacheExpiry: 3600000 // 1 hour
  },
  browser: {
    width: 1200,
    height: 800,
    show: false
  }
};

/**
 * Cache entry structure
 */
export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt: number;
  key: string;
}
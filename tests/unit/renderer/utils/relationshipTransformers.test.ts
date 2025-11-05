import { describe, it, expect } from 'vitest';
import {
  transformRelationType,
  extractEmploymentDetails,
  extractTagDetails,
  formatRelationLabel,
} from '../../../../src/renderer/src/utils/relationshipTransformers';
import type { BackendRelationType, FrontendRelationType } from '../../../../src/types/graph';

describe('relationshipTransformers', () => {
  describe('transformRelationType', () => {
    it('should transform works_at to worksAt', () => {
      const result = transformRelationType('works_at' as BackendRelationType);
      expect(result).toBe('worksAt');
    });

    it('should transform employee_of to worksAt', () => {
      const result = transformRelationType('employee_of' as BackendRelationType);
      expect(result).toBe('worksAt');
    });

    it('should transform tagged_with to taggedWith', () => {
      const result = transformRelationType('tagged_with' as BackendRelationType);
      expect(result).toBe('taggedWith');
    });

    it('should transform has_email to hasEmail', () => {
      const result = transformRelationType('has_email' as BackendRelationType);
      expect(result).toBe('hasEmail');
    });

    it('should transform has_phone to hasPhone', () => {
      const result = transformRelationType('has_phone' as BackendRelationType);
      expect(result).toBe('hasPhone');
    });

    it('should transform has_social_profile to hasSocialProfile', () => {
      const result = transformRelationType('has_social_profile' as BackendRelationType);
      expect(result).toBe('hasSocialProfile');
    });

    it('should transform participated_in to participatedIn', () => {
      const result = transformRelationType('participated_in' as BackendRelationType);
      expect(result).toBe('participatedIn');
    });

    it('should handle unknown types with camelCase conversion', () => {
      const result = transformRelationType('custom_relation_type' as BackendRelationType);
      expect(result).toBe('customRelationType');
    });

    it('should handle types without underscores', () => {
      const result = transformRelationType('related' as BackendRelationType);
      expect(result).toBe('related');
    });
  });

  describe('extractEmploymentDetails', () => {
    it('should extract full employment details', () => {
      const properties = {
        job_title: 'Software Engineer',
        role: 'Backend Developer',
        is_current: true,
        start_date: '2023-01-01',
        end_date: null,
      };

      const result = extractEmploymentDetails(properties);

      expect(result).toEqual({
        jobTitle: 'Software Engineer',
        role: 'Backend Developer',
        isCurrent: true,
        startDate: '2023-01-01',
        endDate: null,
      });
    });

    it('should handle former employment', () => {
      const properties = {
        job_title: 'CTO',
        is_current: false,
        start_date: '2020-01-01',
        end_date: '2023-12-31',
      };

      const result = extractEmploymentDetails(properties);

      expect(result).toEqual({
        jobTitle: 'CTO',
        role: undefined,
        isCurrent: false,
        startDate: '2020-01-01',
        endDate: '2023-12-31',
      });
    });

    it('should handle missing job_title', () => {
      const properties = {
        role: 'Developer',
        is_current: true,
      };

      const result = extractEmploymentDetails(properties);

      expect(result).toEqual({
        jobTitle: undefined,
        role: 'Developer',
        isCurrent: true,
        startDate: undefined,
        endDate: undefined,
      });
    });

    it('should default is_current to true when not specified', () => {
      const properties = {
        job_title: 'Engineer',
      };

      const result = extractEmploymentDetails(properties);

      expect(result.isCurrent).toBe(true);
    });

    it('should handle empty properties object', () => {
      const result = extractEmploymentDetails({});

      expect(result).toEqual({
        jobTitle: undefined,
        role: undefined,
        isCurrent: true,
        startDate: undefined,
        endDate: undefined,
      });
    });

    it('should handle null properties', () => {
      const result = extractEmploymentDetails(null);

      expect(result).toEqual({
        jobTitle: undefined,
        role: undefined,
        isCurrent: true,
        startDate: undefined,
        endDate: undefined,
      });
    });

    it('should handle undefined properties', () => {
      const result = extractEmploymentDetails(undefined);

      expect(result).toEqual({
        jobTitle: undefined,
        role: undefined,
        isCurrent: true,
        startDate: undefined,
        endDate: undefined,
      });
    });

    it('should handle is_current as 0 (SQLite false)', () => {
      const properties = {
        job_title: 'Former CEO',
        is_current: 0,
      };

      const result = extractEmploymentDetails(properties);

      expect(result.isCurrent).toBe(false);
    });

    it('should handle is_current as 1 (SQLite true)', () => {
      const properties = {
        job_title: 'CEO',
        is_current: 1,
      };

      const result = extractEmploymentDetails(properties);

      expect(result.isCurrent).toBe(true);
    });
  });

  describe('extractTagDetails', () => {
    it('should extract tag name', () => {
      const properties = {
        tag_name: 'Conference 2024',
      };

      const result = extractTagDetails(properties);

      expect(result).toEqual({
        tagName: 'Conference 2024',
        category: undefined,
        color: undefined,
      });
    });

    it('should extract full tag details', () => {
      const properties = {
        tag_name: 'VIP',
        category: 'priority',
        color: '#ff0000',
      };

      const result = extractTagDetails(properties);

      expect(result).toEqual({
        tagName: 'VIP',
        category: 'priority',
        color: '#ff0000',
      });
    });

    it('should handle empty properties', () => {
      const result = extractTagDetails({});

      expect(result).toEqual({
        tagName: undefined,
        category: undefined,
        color: undefined,
      });
    });

    it('should handle null properties', () => {
      const result = extractTagDetails(null);

      expect(result).toEqual({
        tagName: undefined,
        category: undefined,
        color: undefined,
      });
    });

    it('should handle undefined properties', () => {
      const result = extractTagDetails(undefined);

      expect(result).toEqual({
        tagName: undefined,
        category: undefined,
        color: undefined,
      });
    });
  });

  describe('formatRelationLabel', () => {
    it('should format worksAt for current employment', () => {
      const result = formatRelationLabel('worksAt' as FrontendRelationType, {
        employmentDetails: {
          jobTitle: 'CEO',
          isCurrent: true,
        },
      });

      expect(result).toBe('Works at (CEO)');
    });

    it('should format worksAt for former employment', () => {
      const result = formatRelationLabel('worksAt' as FrontendRelationType, {
        employmentDetails: {
          jobTitle: 'CTO',
          isCurrent: false,
        },
      });

      expect(result).toBe('Worked at (CTO)');
    });

    it('should format worksAt without job title', () => {
      const result = formatRelationLabel('worksAt' as FrontendRelationType, {
        employmentDetails: {
          isCurrent: true,
        },
      });

      expect(result).toBe('Works at');
    });

    it('should format taggedWith with tag name', () => {
      const result = formatRelationLabel('taggedWith' as FrontendRelationType, {
        tagDetails: {
          tagName: 'Conference 2024',
        },
      });

      expect(result).toBe('Tagged: Conference 2024');
    });

    it('should format taggedWith without tag name', () => {
      const result = formatRelationLabel('taggedWith' as FrontendRelationType, {});

      expect(result).toBe('Tagged');
    });

    it('should format hasEmail', () => {
      const result = formatRelationLabel('hasEmail' as FrontendRelationType, {});

      expect(result).toBe('Has Email');
    });

    it('should format hasPhone', () => {
      const result = formatRelationLabel('hasPhone' as FrontendRelationType, {});

      expect(result).toBe('Has Phone');
    });

    it('should format hasSocialProfile', () => {
      const result = formatRelationLabel('hasSocialProfile' as FrontendRelationType, {});

      expect(result).toBe('Has Social Profile');
    });

    it('should format participatedIn', () => {
      const result = formatRelationLabel('participatedIn' as FrontendRelationType, {});

      expect(result).toBe('Participated In');
    });

    it('should format custom relation types', () => {
      const result = formatRelationLabel('customRelationType' as FrontendRelationType, {});

      expect(result).toBe('Custom Relation Type');
    });

    it('should handle single word types', () => {
      const result = formatRelationLabel('related' as FrontendRelationType, {});

      expect(result).toBe('Related');
    });

    it('should handle null metadata', () => {
      const result = formatRelationLabel('worksAt' as FrontendRelationType, null);

      expect(result).toBe('Works at');
    });

    it('should handle undefined metadata', () => {
      const result = formatRelationLabel('worksAt' as FrontendRelationType, undefined);

      expect(result).toBe('Works at');
    });
  });
});

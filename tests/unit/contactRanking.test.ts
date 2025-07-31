import { describe, it, expect, beforeEach } from '@jest/globals'

describe('Contact Ranking Algorithm', () => {
  interface RelevanceFactors {
    recency: number;        // 0-1, based on days since last contact
    frequency: number;      // 0-1, based on email count
    bidirectional: number;  // 0-1, based on sent/received ratio
    meetings: number;       // 0-1, based on calendar interactions
  }

  const WEIGHTS = {
    recency: 0.3,
    frequency: 0.3,
    bidirectional: 0.2,
    meetings: 0.2
  };

  function calculateRelevanceScore(factors: RelevanceFactors): number {
    return Object.entries(WEIGHTS).reduce((score, [factor, weight]) => {
      return score + (factors[factor as keyof RelevanceFactors] * weight);
    }, 0);
  }

  function calculateRecencyScore(daysSinceLastContact: number): number {
    // Higher score for more recent contact
    // 0 days = 1.0, 30 days = 0.5, 90+ days = 0.1
    if (daysSinceLastContact === 0) return 1.0;
    if (daysSinceLastContact <= 1) return 0.95;
    if (daysSinceLastContact <= 7) return 0.8;
    if (daysSinceLastContact <= 30) return 0.5;
    if (daysSinceLastContact <= 90) return 0.2;
    return 0.1;
  }

  function calculateFrequencyScore(emailCount: number): number {
    // Higher score for more frequent communication
    // Normalize based on typical email volumes
    if (emailCount >= 50) return 1.0;
    if (emailCount >= 20) return 0.8;
    if (emailCount >= 10) return 0.6;
    if (emailCount >= 5) return 0.4;
    if (emailCount >= 2) return 0.2;
    return 0.1;
  }

  function calculateBidirectionalScore(sent: number, received: number): number {
    const total = sent + received;
    if (total === 0) return 0;
    
    const ratio = Math.min(sent, received) / Math.max(sent, received);
    // Perfect balance (ratio = 1.0) gets full score
    // One-way communication (ratio near 0) gets lower score
    return ratio;
  }

  function calculateMeetingsScore(meetingCount: number): number {
    // Calendar meetings indicate stronger relationship
    if (meetingCount >= 10) return 1.0;
    if (meetingCount >= 5) return 0.8;
    if (meetingCount >= 3) return 0.6;
    if (meetingCount >= 1) return 0.4;
    return 0;
  }

  describe('Recency Scoring', () => {
    it('should give highest score to contacts from today', () => {
      expect(calculateRecencyScore(0)).toBe(1.0);
    });

    it('should give high score to contacts from yesterday', () => {
      expect(calculateRecencyScore(1)).toBe(0.95);
    });

    it('should give medium score to contacts from this week', () => {
      expect(calculateRecencyScore(7)).toBe(0.8);
    });

    it('should give low score to very old contacts', () => {
      expect(calculateRecencyScore(120)).toBe(0.1);
    });

    it('should rank recent contacts higher than old ones', () => {
      const todayScore = calculateRecencyScore(0);
      const weekScore = calculateRecencyScore(7);
      const monthScore = calculateRecencyScore(30);
      
      expect(todayScore).toBeGreaterThan(weekScore);
      expect(weekScore).toBeGreaterThan(monthScore);
    });
  });

  describe('Frequency Scoring', () => {
    it('should give highest score to high-volume contacts', () => {
      expect(calculateFrequencyScore(50)).toBe(1.0);
    });

    it('should give medium score to moderate contacts', () => {
      expect(calculateFrequencyScore(10)).toBe(0.6);
    });

    it('should give low score to infrequent contacts', () => {
      expect(calculateFrequencyScore(1)).toBe(0.1);
    });

    it('should rank frequent contacts higher than infrequent ones', () => {
      const highScore = calculateFrequencyScore(25);
      const mediumScore = calculateFrequencyScore(8);
      const lowScore = calculateFrequencyScore(2);
      
      expect(highScore).toBeGreaterThan(mediumScore);
      expect(mediumScore).toBeGreaterThan(lowScore);
    });
  });

  describe('Bidirectional Communication Scoring', () => {
    it('should give highest score to perfectly balanced communication', () => {
      expect(calculateBidirectionalScore(10, 10)).toBe(1.0);
    });

    it('should give lower score to one-way communication', () => {
      const oneWayScore = calculateBidirectionalScore(20, 1);
      expect(oneWayScore).toBeLessThan(0.2);
    });

    it('should give zero score when no communication exists', () => {
      expect(calculateBidirectionalScore(0, 0)).toBe(0);
    });

    it('should handle uneven but reasonable ratios', () => {
      const unevenScore = calculateBidirectionalScore(15, 5);
      expect(unevenScore).toBeCloseTo(0.33, 2);
    });

    it('should rank balanced communication higher than one-way', () => {
      const balancedScore = calculateBidirectionalScore(10, 8);
      const oneWayScore = calculateBidirectionalScore(20, 2);
      
      expect(balancedScore).toBeGreaterThan(oneWayScore);
    });
  });

  describe('Meetings Scoring', () => {
    it('should give highest score to contacts with many meetings', () => {
      expect(calculateMeetingsScore(15)).toBe(1.0);
    });

    it('should give medium score to contacts with some meetings', () => {
      expect(calculateMeetingsScore(3)).toBe(0.6);
    });

    it('should give zero score to contacts with no meetings', () => {
      expect(calculateMeetingsScore(0)).toBe(0);
    });

    it('should rank meeting-heavy contacts higher', () => {
      const highScore = calculateMeetingsScore(8);
      const lowScore = calculateMeetingsScore(1);
      
      expect(highScore).toBeGreaterThan(lowScore);
    });
  });

  describe('Overall Relevance Scoring', () => {
    it('should calculate weighted scores correctly', () => {
      const factors: RelevanceFactors = {
        recency: 1.0,    // Perfect recency
        frequency: 0.6,  // Medium frequency
        bidirectional: 0.8, // Good balance
        meetings: 0.4    // Some meetings
      };

      const expectedScore = (1.0 * 0.3) + (0.6 * 0.3) + (0.8 * 0.2) + (0.4 * 0.2);
      expect(calculateRelevanceScore(factors)).toBeCloseTo(expectedScore, 2);
    });

    it('should rank contacts according to BDD specification example', () => {
      // From BDD spec: colleague@company.com should rank highest
      const colleague: RelevanceFactors = {
        recency: calculateRecencyScore(0), // Today
        frequency: calculateFrequencyScore(25), // 10 sent + 15 received
        bidirectional: calculateBidirectionalScore(10, 15),
        meetings: calculateMeetingsScore(5)
      };

      // ceo@client.com should rank second
      const ceo: RelevanceFactors = {
        recency: calculateRecencyScore(1), // Yesterday
        frequency: calculateFrequencyScore(13), // 5 sent + 8 received
        bidirectional: calculateBidirectionalScore(5, 8),
        meetings: calculateMeetingsScore(3)
      };

      // info@vendor.com should rank lowest
      const vendor: RelevanceFactors = {
        recency: calculateRecencyScore(30), // Last month
        frequency: calculateFrequencyScore(21), // 1 sent + 20 received
        bidirectional: calculateBidirectionalScore(1, 20),
        meetings: calculateMeetingsScore(0)
      };

      const colleagueScore = calculateRelevanceScore(colleague);
      const ceoScore = calculateRelevanceScore(ceo);
      const vendorScore = calculateRelevanceScore(vendor);

      expect(colleagueScore).toBeGreaterThan(ceoScore);
      expect(ceoScore).toBeGreaterThan(vendorScore);
    });

    it('should handle edge cases gracefully', () => {
      // All zeros
      const emptyFactors: RelevanceFactors = {
        recency: 0,
        frequency: 0,
        bidirectional: 0,
        meetings: 0
      };
      expect(calculateRelevanceScore(emptyFactors)).toBe(0);

      // All maximums
      const maxFactors: RelevanceFactors = {
        recency: 1,
        frequency: 1,
        bidirectional: 1,
        meetings: 1
      };
      expect(calculateRelevanceScore(maxFactors)).toBe(1);
    });

    it('should normalize scores to 0-1 range', () => {
      const testCases = [
        { recency: 0.1, frequency: 0.2, bidirectional: 0.3, meetings: 0.4 },
        { recency: 1.0, frequency: 0.5, bidirectional: 0.8, meetings: 0.2 },
        { recency: 0.7, frequency: 0.9, bidirectional: 0.1, meetings: 1.0 }
      ];

      testCases.forEach(factors => {
        const score = calculateRelevanceScore(factors as RelevanceFactors);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      });
    });
  });

  describe('Real-world Contact Scenarios', () => {
    it('should rank active client contacts highest', () => {
      const activeClient: RelevanceFactors = {
        recency: calculateRecencyScore(0), // Today
        frequency: calculateFrequencyScore(30),
        bidirectional: calculateBidirectionalScore(15, 15),
        meetings: calculateMeetingsScore(8)
      };

      const score = calculateRelevanceScore(activeClient);
      expect(score).toBeGreaterThan(0.8); // Should be high priority
    });

    it('should rank newsletter contacts low', () => {
      const newsletter: RelevanceFactors = {
        recency: calculateRecencyScore(7), // Weekly newsletter
        frequency: calculateFrequencyScore(52), // Weekly emails
        bidirectional: calculateBidirectionalScore(0, 52), // One-way
        meetings: calculateMeetingsScore(0)
      };

      const score = calculateRelevanceScore(newsletter);
      expect(score).toBeLessThan(0.4); // Should be low priority due to one-way
    });

    it('should rank dormant contacts appropriately', () => {
      const dormant: RelevanceFactors = {
        recency: calculateRecencyScore(180), // 6 months ago
        frequency: calculateFrequencyScore(3), // Few emails total
        bidirectional: calculateBidirectionalScore(1, 2),
        meetings: calculateMeetingsScore(0)
      };

      const score = calculateRelevanceScore(dormant);
      expect(score).toBeLessThan(0.3); // Should be very low priority
    });

    it('should rank meeting-heavy contacts highly even with low email volume', () => {
      const meetingContact: RelevanceFactors = {
        recency: calculateRecencyScore(2), // Recent meeting
        frequency: calculateFrequencyScore(4), // Low email volume
        bidirectional: calculateBidirectionalScore(2, 2),
        meetings: calculateMeetingsScore(12) // Many meetings
      };

      const score = calculateRelevanceScore(meetingContact);
      expect(score).toBeGreaterThan(0.5); // Meetings should boost score significantly
    });
  });
});
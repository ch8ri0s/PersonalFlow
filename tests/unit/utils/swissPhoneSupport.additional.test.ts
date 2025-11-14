import { formatPhoneToE164 } from '../../../src/utils/contactHelpers';

describe('EU/Swiss Phone Normalization - additional cases', () => {
  it('normalizes Swiss number with leading 0041 to +41', () => {
    const res = formatPhoneToE164('0041 44 123 45 67', 'CH');
    expect(res.isValid).toBe(true);
    expect(res.formatted).toBe('+41441234567');
    expect(res.displayFormat).toBe('+41 44 123 45 67');
    expect(res.country).toBe('CH');
  });

  it('normalizes Swiss local with accidental double zero prefix 0044 → 044 to +41', () => {
    // simulate input like '00441234567' where extra zero leads, covered by implementation safeguards
    const res = formatPhoneToE164('0044 123 45 67', 'CH');
    // Implementation currently treats this as local swiss when afterOneZero starts with 044
    expect(res.isValid).toBe(true);
    expect(res.formatted?.startsWith('+41')).toBe(true);
  });

  it('uses FR as default locale to force +33 for 06 French mobiles', () => {
    const res = formatPhoneToE164('06 12 34 56 78', 'FR');
    expect(res.isValid).toBe(true);
    expect(res.formatted).toBe('+33612345678');
    expect(res.country).toBe('FR');
    expect(res.type).toBe('mobile');
  });

  it('resolves 020 London format (11 digits) to GB', () => {
    const uk = formatPhoneToE164('020 7946 0958', 'GB');
    expect(uk.isValid).toBe(true);
    expect(uk.country).toBe('GB');
  });
});

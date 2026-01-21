import { vi } from 'vitest';
import ContactService from '../../../src/services/ContactService';
import { ContactServiceTestHelper } from '../../helpers/ContactServiceTestHelper';

let db: any;
let service: any;

describe('ContactService.create EU/CH handling', () => {
  beforeEach(async () => {
    db = ContactServiceTestHelper.createMockDatabase();
    service = new EntityService(db as any);
    await service.initialize();
    // Spy on method service
    service.methodService = {
      addContactMethod: vi.fn(async (_id: string, method: any) => ({
        success: true,
        data: 'm1',
        method,
      })),
    };
    // Make getById return methods we inserted
    db.dbAll.mockResolvedValueOnce([]); // initial test query in initialize
    db.dbGet.mockResolvedValue({ id: 'c1', first_name: 'X', last_name: 'Y' });
    db.dbAll.mockResolvedValue([]);
  });

  it('normalizes Swiss local mobile to E.164 +41', async () => {
    const res = await service.create({
      first_name: 'Ueli',
      last_name: 'Muller',
      phones: [{ value: '079 123 45 67', isPrimary: true }],
      emails: [{ value: 'ueli@example.ch', isPrimary: true }],
    });
    expect(res.success).toBe(true);
    const calls = (
      service.methodService.addContactMethod as jest.Mock
    ).mock.calls.filter(([, m]: any[]) => m.method_type === 'phone');
    expect(calls.length).toBeGreaterThan(0);
    const phoneValue = calls[0][1].value as string;
    expect(phoneValue).toMatch(/^\+41\d{9}$/);
  });

  it('preserves international CH number as-is', async () => {
    const res = await service.create({
      first_name: 'Roger',
      last_name: 'Federer',
      phones: [{ value: '+41 79 987 65 43', isPrimary: true }],
      emails: [{ value: 'roger@example.ch', isPrimary: true }],
    });
    expect(res.success).toBe(true);
    const calls = (
      service.methodService.addContactMethod as jest.Mock
    ).mock.calls.filter(([, m]: any[]) => m.method_type === 'phone');
    const phoneValue = calls[0][1].value as string;
    expect(phoneValue).toMatch(/^\+41\d{9}$/);
  });

  it('formats FR mobile 06.. to +33', async () => {
    const res = await service.create({
      first_name: 'François',
      last_name: 'Dupont',
      phones: [{ value: '06 12 34 56 78', isPrimary: true }],
      emails: [{ value: 'francois@example.fr', isPrimary: true }],
    });
    expect(res.success).toBe(true);
    const calls = (
      service.methodService.addContactMethod as jest.Mock
    ).mock.calls.filter(([, m]: any[]) => m.method_type === 'phone');
    const phoneValue = calls[0][1].value as string;
    expect(phoneValue).toMatch(/^\+33\d{9}$/);
  });

  it('handles multiple emails and sets primary correctly', async () => {
    await service.create({
      first_name: 'Hans',
      last_name: 'Meyer',
      emails: [
        { value: 'hans.work@example.ch', isPrimary: true, label: 'work' },
        { value: 'hans.home@example.ch', label: 'home' },
      ],
    });
    const calls = (
      service.methodService.addContactMethod as jest.Mock
    ).mock.calls.filter(([, m]: any[]) => m.method_type === 'email');
    expect(calls.length).toBeGreaterThan(1);
    const primary = calls.find(([, m]: any[]) => m.is_primary === true);
    expect(primary?.[1]?.value).toContain('hans.work@');
  });
});

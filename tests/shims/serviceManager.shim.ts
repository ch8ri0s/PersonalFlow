type MethodType = 'email' | 'phone' | 'meeting';

interface InMemoryMethod {
  id: string;
  contact_id: string;
  method_type: MethodType;
  subtype?: string;
  value: string;
  is_primary: boolean;
  metadata?: Record<string, any> | null;
}

interface InMemoryContact {
  id: string;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  email?: string;
  phone?: string;
  organization?: string;
  notes?: string;
  last_contacted?: string;
  created_at?: string;
  updated_at?: string;
  meeting_ids?: Array<{
    id: string;
    platform: string;
    meeting_id: string;
    is_primary: boolean;
  }>;
  emails?: Array<{
    id: string;
    email: string;
    type?: string;
    is_primary: boolean;
  }>;
  phones?: Array<{
    id: string;
    phone: string;
    type?: string;
    is_primary: boolean;
    is_whatsapp?: boolean;
  }>;
}

class InMemoryContactService {
  private contacts = new Map<string, InMemoryContact>();
  private methods = new Map<string, InMemoryMethod>();

  async initialize(): Promise<void> {}

  async clearAll(): Promise<void> {
    this.contacts.clear();
    this.methods.clear();
  }

  private generateId(): string {
    return (
      (globalThis.crypto as any)?.randomUUID?.() ||
      Math.random().toString(36).slice(2)
    );
  }

  private refreshContactArrays(contactId: string): void {
    const c = this.contacts.get(contactId);
    if (!c) return;

    const methods = Array.from(this.methods.values()).filter(
      (m) => m.contact_id === contactId
    );

    const emailMethods = methods.filter((m) => m.method_type === 'email');
    const phoneMethods = methods.filter((m) => m.method_type === 'phone');
    const meetingMethods = methods.filter((m) => m.method_type === 'meeting');

    // Build arrays with ids and single primary enforcement
    const emails = emailMethods.map((m) => ({
      id: m.id,
      email: m.value,
      type: m.subtype,
      is_primary: m.is_primary,
    }));
    const phones = phoneMethods.map((m) => ({
      id: m.id,
      phone: m.value,
      type: m.subtype,
      is_primary: m.is_primary,
      is_whatsapp: !!(
        m.metadata &&
        (m.metadata.is_whatsapp || m.metadata.whatsapp)
      ),
    }));
    const meeting_ids = meetingMethods.map((m) => ({
      id: m.id,
      platform: m.subtype || 'zoom',
      meeting_id: m.value,
      is_primary: m.is_primary,
    }));

    // Ensure only one primary per type in arrays (reflect current methods)
    const enforceSinglePrimary = <T extends { is_primary: boolean }>(
      arr: T[]
    ) => {
      const firstPrimaryIndex = arr.findIndex((a) => a.is_primary);
      if (firstPrimaryIndex > -1) {
        arr.forEach((a, idx) => {
          a.is_primary = idx === firstPrimaryIndex;
        });
      }
    };
    enforceSinglePrimary(emails);
    enforceSinglePrimary(phones);
    enforceSinglePrimary(meeting_ids);

    c.emails = emails;
    c.phones = phones;
    c.meeting_ids = meeting_ids;

    c.email = emails.find((e) => e.is_primary)?.email || emails[0]?.email;
    c.phone = phones.find((p) => p.is_primary)?.phone || phones[0]?.phone;
  }

  private isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  private isValidPhone(value: string): boolean {
    return /^\+?[0-9\-\s()]{7,}$/.test(value);
  }

  async create(data: Partial<InMemoryContact>): Promise<any> {
    // Validate required fields
    if (!data.first_name || !data.last_name) {
      return {
        success: false,
        error: 'first_name and last_name are required fields',
      };
    }

    // Pre-validate emails before creating contact
    const serviceData = data as any;
    if (serviceData.emails && Array.isArray(serviceData.emails)) {
      for (const email of serviceData.emails) {
        if (!email.value || !this.isValidEmail(email.value)) {
          return {
            success: false,
            error: 'Invalid email format provided',
          };
        }
      }
    }

    const id = this.generateId();
    const now = new Date().toISOString();

    const contact: InMemoryContact = {
      id,
      ...data,
      display_name:
        data.display_name ||
        `${data.first_name || ''} ${data.last_name || ''}`.trim(),
      created_at: now,
      updated_at: now,
      emails: [],
      phones: [],
      meeting_ids: [],
    } as InMemoryContact;

    // Seed into map before adding methods
    this.contacts.set(id, contact);

    // Handle modern array formats with service input format {value, label, isPrimary}
    if (serviceData.emails && Array.isArray(serviceData.emails)) {
      for (const email of serviceData.emails) {
        const methodResult = await this.addContactMethod(id, {
          method_type: 'email',
          subtype: email.label || 'work',
          value: email.value,
          is_primary: email.isPrimary ?? false,
        });

        if (!methodResult.success) {
          // Clean up - remove the contact if method addition fails
          this.contacts.delete(id);
          return methodResult;
        }
      }
    }

    if (serviceData.phones && Array.isArray(serviceData.phones)) {
      for (const phone of serviceData.phones) {
        if (!phone.value) continue;

        const methodResult = await this.addContactMethod(id, {
          method_type: 'phone',
          subtype: phone.label || 'mobile',
          value: phone.value,
          is_primary: phone.isPrimary ?? false,
        });

        if (!methodResult.success) {
          return methodResult;
        }
      }
    }

    // Handle legacy email/phone fields
    if (data.email && !serviceData.emails) {
      await this.addContactMethod(id, {
        method_type: 'email',
        subtype: 'work',
        value: data.email as string,
        is_primary: true,
      });
    }
    if (data.phone && !serviceData.phones) {
      await this.addContactMethod(id, {
        method_type: 'phone',
        subtype: 'work',
        value: data.phone as string,
        is_primary: true,
      });
    }

    // Ensure arrays are populated
    this.refreshContactArrays(id);
    return { success: true, data: this.contacts.get(id) };
  }

  async addContactMethod(
    contactId: string,
    method: {
      method_type: MethodType;
      subtype?: string;
      value: string;
      is_primary: boolean;
      metadata?: any;
    }
  ): Promise<any> {
    if (!this.contacts.has(contactId))
      return { success: false, message: 'Contact not found' };

    // Basic validation
    if (method.method_type === 'email' && !this.isValidEmail(method.value)) {
      return { success: false, message: 'Invalid email format' };
    }
    if (method.method_type === 'phone' && !this.isValidPhone(method.value)) {
      return { success: false, message: 'Invalid phone format' };
    }

    // In modern schema, duplicate emails across contacts are allowed
    // Remove this validation block

    // Duplicate within contact
    const dupSame = Array.from(this.methods.values()).find(
      (m) =>
        m.contact_id === contactId &&
        m.method_type === method.method_type &&
        m.value === method.value
    );
    if (dupSame)
      return { success: false, message: 'Contact method already exists' };

    const id = this.generateId();
    const entry: InMemoryMethod = {
      id,
      contact_id: contactId,
      method_type: method.method_type,
      subtype: method.subtype,
      value: method.value,
      is_primary: !!method.is_primary,
      metadata: method.metadata ?? null,
    };

    // Enforce only one primary per type in methods
    if (entry.is_primary) {
      for (const m of this.methods.values()) {
        if (m.contact_id === contactId && m.method_type === entry.method_type) {
          m.is_primary = false;
        }
      }
    }

    this.methods.set(id, entry);

    // Also update contact arrays directly
    const c = this.contacts.get(contactId)!;
    if (entry.method_type === 'email') {
      c.emails = c.emails || [];
      if (entry.is_primary) {
        c.emails.forEach((e) => {
          e.is_primary = false;
        });
      }
      c.emails.push({
        id: entry.id,
        email: entry.value,
        type: entry.subtype,
        is_primary: entry.is_primary,
      });
      if (entry.is_primary) c.email = entry.value;
    } else if (entry.method_type === 'phone') {
      c.phones = c.phones || [];
      if (entry.is_primary) {
        c.phones.forEach((p) => {
          p.is_primary = false;
        });
      }
      const is_whatsapp = !!(
        entry.metadata &&
        (entry.metadata.is_whatsapp || entry.metadata.whatsapp)
      );
      c.phones.push({
        id: entry.id,
        phone: entry.value,
        type: entry.subtype,
        is_primary: entry.is_primary,
        is_whatsapp,
      });
      if (entry.is_primary) c.phone = entry.value;
    } else if (entry.method_type === 'meeting') {
      c.meeting_ids = c.meeting_ids || [];
      if (entry.is_primary) {
        c.meeting_ids.forEach((m) => {
          m.is_primary = false;
        });
      }
      c.meeting_ids.push({
        id: entry.id,
        platform: entry.subtype || 'zoom',
        meeting_id: entry.value,
        is_primary: entry.is_primary,
      });
    }

    // Rebuild arrays from methods for consistency
    this.refreshContactArrays(contactId);

    return { success: true, data: { id } };
  }

  async getContactMethods(
    contactId: string,
    methodType?: MethodType
  ): Promise<any> {
    // If a specific type is requested, return union of methods map and contact arrays (de-duplicated)
    if (methodType) {
      let list = Array.from(this.methods.values()).filter(
        (m) => m.contact_id === contactId && m.method_type === methodType
      );
      const c = this.contacts.get(contactId);
      if (c) {
        let fromArrays: any[] = [];
        if (methodType === 'email' && c.emails) {
          fromArrays = c.emails.map((e) => ({
            id: e.id,
            contact_id: contactId,
            method_type: 'email' as MethodType,
            subtype: e.type,
            value: e.email,
            is_primary: e.is_primary,
            metadata: null,
          }));
        } else if (methodType === 'phone' && c.phones) {
          fromArrays = c.phones.map((p) => ({
            id: p.id,
            contact_id: contactId,
            method_type: 'phone' as MethodType,
            subtype: p.type,
            value: p.phone,
            is_primary: p.is_primary,
            metadata: { is_whatsapp: p.is_whatsapp },
          }));
        } else if (methodType === 'meeting' && c.meeting_ids) {
          fromArrays = c.meeting_ids.map((m) => ({
            id: m.id,
            contact_id: contactId,
            method_type: 'meeting' as MethodType,
            subtype: m.platform,
            value: m.meeting_id,
            is_primary: m.is_primary,
            metadata: null,
          }));
        }
        const key = (m: any) => `${m.method_type}:${m.value}`;
        const seen = new Set(list.map(key));
        for (const m of fromArrays) {
          const k = key(m);
          if (!seen.has(k)) {
            list.push(m);
            seen.add(k);
          }
        }
      }
      return { success: true, data: list };
    }

    const c = this.contacts.get(contactId);
    let list: any[] = [];
    if (c) {
      // Build from arrays for the aggregate case
      if (c.emails && c.emails.length > 0) {
        list = list.concat(
          c.emails.map((e) => ({
            id: e.id,
            contact_id: contactId,
            method_type: 'email' as MethodType,
            subtype: e.type,
            value: e.email,
            is_primary: e.is_primary,
            metadata: null,
          }))
        );
      }
      if (c.phones && c.phones.length > 0) {
        list = list.concat(
          c.phones.map((p) => ({
            id: p.id,
            contact_id: contactId,
            method_type: 'phone' as MethodType,
            subtype: p.type,
            value: p.phone,
            is_primary: p.is_primary,
            metadata: { is_whatsapp: p.is_whatsapp },
          }))
        );
      }
      if (c.meeting_ids && c.meeting_ids.length > 0) {
        list = list.concat(
          c.meeting_ids.map((m) => ({
            id: m.id,
            contact_id: contactId,
            method_type: 'meeting' as MethodType,
            subtype: m.platform,
            value: m.meeting_id,
            is_primary: m.is_primary,
            metadata: null,
          }))
        );
      }

      // Merge from internal methods map to ensure consistency
      const mapList = Array.from(this.methods.values()).filter(
        (m) => m.contact_id === contactId
      );
      const key = (m: any) => `${m.method_type}:${m.value}`;
      const existing = new Set(list.map(key));
      for (const m of mapList) {
        const k = key(m);
        if (!existing.has(k)) {
          list.push({ ...m });
          existing.add(k);
        }
      }
    }
    return { success: true, data: list };
  }

  async updateContactMethod(
    methodId: string,
    updates: Partial<{
      value: string;
      subtype: string;
      is_primary: boolean;
      metadata: any;
    }>
  ): Promise<any> {
    const m = this.methods.get(methodId);
    if (!m) return { success: false, message: 'Contact method not found' };

    if (updates.is_primary === true) {
      for (const x of this.methods.values()) {
        if (x.contact_id === m.contact_id && x.method_type === m.method_type)
          x.is_primary = false;
      }
    }

    if (updates.value !== undefined) {
      if (m.method_type === 'email' && !this.isValidEmail(updates.value))
        return { success: false, message: 'Invalid email format' };
      if (m.method_type === 'phone' && !this.isValidPhone(updates.value))
        return { success: false, message: 'Invalid phone format' };
      m.value = updates.value;
    }
    if (updates.subtype !== undefined) m.subtype = updates.subtype;
    if (updates.is_primary !== undefined) m.is_primary = updates.is_primary;
    if (updates.metadata !== undefined) m.metadata = updates.metadata;

    this.refreshContactArrays(m.contact_id);
    return { success: true, data: true };
  }

  async removeContactMethod(methodId: string): Promise<any> {
    const m = this.methods.get(methodId);
    if (!m) return { success: false, message: 'Contact method not found' };
    this.methods.delete(methodId);
    this.refreshContactArrays(m.contact_id);
    return { success: true, data: true };
  }

  async getById(id: string): Promise<InMemoryContact | null> {
    const c = this.contacts.get(id);
    if (!c) return null;
    // Ensure arrays are up to date
    this.refreshContactArrays(id);
    return { ...this.contacts.get(id)! };
  }

  async getAll(): Promise<InMemoryContact[]> {
    return Array.from(this.contacts.values());
  }

  async update(id: string, data: Partial<InMemoryContact>): Promise<any> {
    const contact = this.contacts.get(id);
    if (!contact) {
      throw new Error('Contact not found');
    }

    // Update basic fields
    if (data.first_name !== undefined) contact.first_name = data.first_name;
    if (data.last_name !== undefined) contact.last_name = data.last_name;
    if (data.notes !== undefined) contact.notes = data.notes;
    if (data.organization !== undefined)
      contact.organization = data.organization;

    // Update timestamps
    contact.updated_at = new Date().toISOString();

    // Refresh arrays to ensure consistency
    this.refreshContactArrays(id);

    return { success: true, data: { ...this.contacts.get(id)! } };
  }

  async delete(id: string): Promise<any> {
    const contact = this.contacts.get(id);
    if (!contact) {
      throw new Error('Contact not found');
    }

    this.contacts.delete(id);
    for (const [mid, m] of Array.from(this.methods.entries())) {
      if (m.contact_id === id) this.methods.delete(mid);
    }
    return { success: true, data: true };
  }

  async updateLastContacted(
    contactId: string,
    timestamp: string
  ): Promise<any> {
    const contact = this.contacts.get(contactId);
    if (!contact) {
      // Placeholder implementation returns success even for invalid IDs
      return { success: true, data: true };
    }

    // Update last_contacted field
    contact.last_contacted = timestamp;
    contact.updated_at = new Date().toISOString();
    return { success: true, data: true };
  }

  async search(query: string): Promise<InMemoryContact[]> {
    const results: InMemoryContact[] = [];
    const lowerQuery = query.toLowerCase();

    for (const contact of this.contacts.values()) {
      const matchesName =
        contact.first_name?.toLowerCase().includes(lowerQuery) ||
        contact.last_name?.toLowerCase().includes(lowerQuery);
      const matchesEmail = contact.email?.toLowerCase().includes(lowerQuery);
      const matchesPhone = contact.phone?.includes(query);
      const matchesOrganization = contact.organization
        ?.toLowerCase()
        .includes(lowerQuery);

      // Also search in email and phone arrays
      const matchesEmailArrays = contact.emails?.some((e) =>
        e.email.toLowerCase().includes(lowerQuery)
      );
      const matchesPhoneArrays = contact.phones?.some((p) =>
        p.phone.includes(query)
      );

      if (
        matchesName ||
        matchesEmail ||
        matchesPhone ||
        matchesOrganization ||
        matchesEmailArrays ||
        matchesPhoneArrays
      ) {
        this.refreshContactArrays(contact.id);
        results.push({ ...contact });
      }
    }

    return results;
  }

  async getByOrganization(organization: string): Promise<InMemoryContact[]> {
    const results: InMemoryContact[] = [];
    const lowerOrg = organization.toLowerCase();

    for (const contact of this.contacts.values()) {
      if (contact.organization?.toLowerCase() === lowerOrg) {
        this.refreshContactArrays(contact.id);
        results.push({ ...contact });
      }
    }

    return results;
  }
}

export class ServiceManager {
  private contactService: InMemoryContactService | null = null;

  async initialize(): Promise<void> {
    this.contactService = new InMemoryContactService();
    await this.contactService.initialize();
  }

  async shutdown(): Promise<void> {
    this.contactService = null;
  }

  async clearAll(): Promise<void> {
    if (this.contactService) {
      await this.contactService.clearAll();
    }
  }

  getService(name: string): any {
    if (name === 'ContactService') return this.contactService;
    return null;
  }
}

export default ServiceManager;

// Core entity types for the renderer process

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  source?: string;
  tags?: string[];
}

export interface Contact extends BaseEntity {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  email?: string;
  phone?: string;
  position?: string;
  companyId?: string;
  companyName?: string;
  bio?: string;
  location?: string;
  linkedinUrl?: string;
  twitterHandle?: string;
  notes?: string;
  lastContactedAt?: string;
  avatar?: string;
}

export interface Company extends BaseEntity {
  name: string;
  industry?: string;
  website?: string;
  location?: string;
  size?: string;
  founded?: string;
  description?: string;
  specialties?: string[];
  linkedinUrl?: string;
  contactCount?: number;
  revenue?: string;
  employees?: number;
  type?: string;
  logoUrl?: string;
}

export interface Note extends BaseEntity {
  content: string;
  entityId: string;
  entityType: string;
  title?: string;
}

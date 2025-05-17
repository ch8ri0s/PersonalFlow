export interface Contact {
  id: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  description?: string;
  created_at: number;
  updated_at: number;
  tags?: string[];
}

export interface ContactUpdateResponse {
  success: boolean;
  data: Contact;
  error?: string;
}

export interface ContactCreateResponse {
  success: boolean;
  data: Contact;
  error?: string;
} 
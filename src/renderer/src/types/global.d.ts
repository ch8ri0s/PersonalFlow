/**
 * Simplified Global Type Definitions for PersonalFlow CRM
 * Single-user desktop app - minimal API surface
 */

import { Contact } from '../../../types/database';
import { ServiceResult } from '../../../types/services';

// Legacy support for components still using these interfaces
interface Note {
  id: string;
  content: string;
  created_at: number;
  updated_at: number;
  contact_id: string;
}

interface Reminder {
  id: string;
  title: string;
  description?: string;
  due_date: number;
  completed: boolean;
  contact_id: string;
  created_at: number;
  updated_at: number;
}
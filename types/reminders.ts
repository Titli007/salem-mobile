import { Database } from './database';

export type PracticeGroupReminder = Database['public']['Tables']['practice_group_reminders']['Row'];
export type InsertPracticeGroupReminder = Database['public']['Tables']['practice_group_reminders']['Insert'];
export type UpdatePracticeGroupReminder = Database['public']['Tables']['practice_group_reminders']['Update'];

// Recurrence types
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'once' | 'sequence';

export interface RecurrenceDetails {
  notificationId?: string;
  hour?: number;
  minute?: number;
  originalType?: RecurrenceType;
  daysOfWeek?: number[]; // 0-6 for weekly
  sequenceStartTime?: string; // ISO string for when the sequence started
}

export interface PracticeProgress {
  id: string;
  user_id: string;
  reflection_id: string;
  practice_index: 0 | 1 | 2;
  completed_at: string;
  first_completed_at: string;
  completion_count: number;
  is_released?: boolean;
  released_at?: string | null;
}

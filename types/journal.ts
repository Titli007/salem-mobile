/**
 * Journal Types
 *
 * Type definitions for the private journal feature.
 * Journal entries are stored locally only and never sent to the server.
 */

/**
 * A single journal entry with all associated content
 */
export interface JournalEntry {
  id: string;
  title: string;
  content: string; // Plain text or markdown-formatted
  imageUris: string[]; // Local file system URIs
  voiceNoteUris: string[]; // Local file system URIs for voice notes
  createdAt: string; // ISO date string
  updatedAt: string; // ISO date string
}

/**
 * Encrypted journal entry for storage
 * The actual content is encrypted for privacy
 */
export interface EncryptedJournalEntry {
  id: string;
  encryptedData: string; // Base64 encrypted JSON of JournalEntry content
  nonce: string; // Base64 nonce used for encryption
  createdAt: string;
  updatedAt: string;
}

/**
 * Text formatting options available in the journal editor
 */
export type TextFormatting = "bold" | "italic" | "underline" | "normal";

/**
 * Represents a range of text with a specific format
 */
export interface FormattingRange {
  start: number;
  end: number;
  format: TextFormatting;
}

/**
 * Data needed to create a new journal entry
 */
export type CreateJournalEntry = Omit<JournalEntry, "id" | "createdAt" | "updatedAt">;

/**
 * Data for updating an existing journal entry
 */
export type UpdateJournalEntry = Partial<Omit<JournalEntry, "id" | "createdAt">>;

/**
 * Journal entry with computed display properties
 */
export interface JournalEntryDisplay extends JournalEntry {
  dateLabel: string; // "TODAY", "YESTERDAY", or formatted date
  preview: string; // First 100 chars of content
}

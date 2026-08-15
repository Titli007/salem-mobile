/**
 * Journal Service
 *
 * Handles local storage operations for private journal entries.
 * Uses AsyncStorage for metadata and FileSystem for media files.
 * All data is encrypted using a device-specific key for privacy.
 *
 * CRITICAL: Journal entries are NEVER sent to the server.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Paths, Directory, File } from "expo-file-system";
import {
  JournalEntry,
  EncryptedJournalEntry,
  CreateJournalEntry,
  UpdateJournalEntry,
  JournalEntryDisplay,
} from "@/types/journal";
import {
  encryptWithTempKey,
  decryptWithTempKey,
  generateTempKey,
  initPRNG,
} from "@/lib/encryption";

// Storage keys
const STORAGE_KEY = "@neshama_journal_entries";
const DEVICE_KEY_STORAGE = "@neshama_journal_device_key";

// Device-local journal data that must survive logout/account-clear. Journals
// are device-scoped and NEVER synced to the server, so a logout must not wipe
// them. Consumed by syncService.clearAllCaches to exclude these from the purge.
export const JOURNAL_STORAGE_KEYS: string[] = [STORAGE_KEY, DEVICE_KEY_STORAGE];

/**
 * Generate a UUID for new entries with timestamp for uniqueness
 */
function generateUUID(): string {
  const timestamp = Date.now().toString(36);
  const randomPart = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
  return `${timestamp}-${randomPart}`;
}

/**
 * Get or create a device-specific encryption key
 */
async function getOrCreateDeviceKey(): Promise<string> {
  let key = await AsyncStorage.getItem(DEVICE_KEY_STORAGE);
  if (!key) {
    key = await generateTempKey();
    await AsyncStorage.setItem(DEVICE_KEY_STORAGE, key);
  }
  return key;
}

/**
 * Encrypt a journal entry for storage
 */
async function encryptEntry(entry: JournalEntry): Promise<EncryptedJournalEntry> {
  await initPRNG();
  const deviceKey = await getOrCreateDeviceKey();

  // Extract the content to encrypt (excluding id, createdAt, updatedAt)
  const contentToEncrypt = {
    title: entry.title,
    content: entry.content,
    imageUris: entry.imageUris,
    voiceNoteUris: entry.voiceNoteUris,
  };

  const { encryptedText, nonce } = await encryptWithTempKey(
    JSON.stringify(contentToEncrypt),
    deviceKey
  );

  return {
    id: entry.id,
    encryptedData: encryptedText,
    nonce,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

/**
 * Decrypt a stored journal entry
 */
async function decryptEntry(encrypted: EncryptedJournalEntry): Promise<JournalEntry> {
  const deviceKey = await getOrCreateDeviceKey();

  const decryptedJson = await decryptWithTempKey(
    encrypted.encryptedData,
    encrypted.nonce,
    deviceKey
  );

  const content = JSON.parse(decryptedJson);

  return {
    id: encrypted.id,
    title: content.title,
    content: content.content,
    imageUris: content.imageUris || [],
    voiceNoteUris: content.voiceNoteUris || (content.voiceNoteUri ? [content.voiceNoteUri] : []),
    createdAt: encrypted.createdAt,
    updatedAt: encrypted.updatedAt,
  };
}

/**
 * Get all encrypted entries from storage
 */
async function getAllEncryptedEntries(): Promise<EncryptedJournalEntry[]> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    return json ? JSON.parse(json) : [];
  } catch (error) {
    console.error("Failed to read journal entries from storage:", error);
    return [];
  }
}

function htmlToPlainText(html: string): string {
  if (!html) return "";

  let text = html;
  text = text.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, " ");
  text = text.replace(/<\s*br\s*\/?>/gi, " ");
  text = text.replace(/<\s*\/\s*(p|div|li|h1|h2|h3|h4|h5|h6)\s*>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return text.replace(/\s+/g, " ").trim();
}

/**
 * Save all encrypted entries to storage
 */
async function saveAllEncryptedEntries(
  entries: EncryptedJournalEntry[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (error) {
    console.error("Failed to save journal entries to storage:", error);
    throw error;
  }
}

/**
 * Ensure the journal directory exists for an entry
 */
async function ensureJournalDir(entryId: string): Promise<Directory> {
  const journalDir = new Directory(Paths.document, "journal");
  if (!journalDir.exists) {
    await journalDir.create();
  }

  const entryDir = new Directory(journalDir, entryId);

  if (!entryDir.exists) {
    await entryDir.create();
  }

  return entryDir;
}

/**
 * Format date for display (TODAY, YESTERDAY, or date)
 */
function formatDateLabel(dateString: string): string {
  const date = new Date(dateString);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  // Reset time for comparison
  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const yesterdayDay = new Date(
    yesterday.getFullYear(),
    yesterday.getMonth(),
    yesterday.getDate()
  );

  if (dateDay.getTime() === todayDay.getTime()) {
    return "TODAY";
  } else if (dateDay.getTime() === yesterdayDay.getTime()) {
    return "YESTERDAY";
  } else {
    return date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
    }).toUpperCase();
  }
}

export const journalService = {
  /**
   * Get all journal entries, decrypted and sorted by date
   */
  async getAllEntries(): Promise<JournalEntryDisplay[]> {
    const encrypted = await getAllEncryptedEntries();

    // Decrypt all entries
    const decrypted = await Promise.all(
      encrypted.map(async (e) => {
        try {
          return await decryptEntry(e);
        } catch (error) {
          console.error(`Failed to decrypt entry ${e.id}:`, error);
          return null;
        }
      })
    );

    // Filter out failed decryptions and add display properties
    const entries = decrypted
      .filter((e): e is JournalEntry => e !== null)
      .map((entry) => ({
        ...entry,
        dateLabel: formatDateLabel(entry.updatedAt),
        preview: htmlToPlainText(entry.content).substring(0, 100),
      }))
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

    return entries;
  },

  /**
   * Get a single journal entry by ID
   */
  async getEntry(id: string): Promise<JournalEntry | null> {
    const encrypted = await getAllEncryptedEntries();
    const entry = encrypted.find((e) => e.id === id);

    if (!entry) {
      return null;
    }

    try {
      return await decryptEntry(entry);
    } catch (error) {
      console.error(`Failed to decrypt entry ${id}:`, error);
      return null;
    }
  },

  /**
   * Create a new journal entry
   * Returns the new entry with generated ID
   */
  async createEntry(data?: Partial<CreateJournalEntry>): Promise<JournalEntry> {
    const now = new Date().toISOString();
    const id = generateUUID();

    const entry: JournalEntry = {
      id,
      title: data?.title || "",
      content: data?.content || "",
      imageUris: data?.imageUris || [],
      voiceNoteUris: data?.voiceNoteUris || [],
      createdAt: now,
      updatedAt: now,
    };

    // Encrypt and save
    const encrypted = await encryptEntry(entry);
    const allEncrypted = await getAllEncryptedEntries();
    allEncrypted.push(encrypted);
    await saveAllEncryptedEntries(allEncrypted);

    return entry;
  },

  /**
   * Update an existing journal entry
   */
  async updateEntry(id: string, updates: UpdateJournalEntry): Promise<JournalEntry> {
    const allEncrypted = await getAllEncryptedEntries();
    const index = allEncrypted.findIndex((e) => e.id === id);

    if (index === -1) {
      throw new Error(`Journal entry ${id} not found`);
    }

    // Decrypt, update, re-encrypt
    const existing = await decryptEntry(allEncrypted[index]);
    const updated: JournalEntry = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    const encrypted = await encryptEntry(updated);
    allEncrypted[index] = encrypted;
    await saveAllEncryptedEntries(allEncrypted);

    return updated;
  },

  /**
   * Delete a journal entry and all associated media
   */
  async deleteEntry(id: string): Promise<void> {
    // First get the entry to find associated media
    const entry = await this.getEntry(id);

    if (entry) {
      // Delete associated media files
      for (const uri of entry.imageUris) {
        await this.deleteMedia(uri);
      }
      for (const uri of entry.voiceNoteUris) {
        await this.deleteMedia(uri);
      }

      // Delete the entry directory
      try {
        const journalDir = new Directory(Paths.document, "journal");
        const entryDir = new Directory(journalDir, id);
        if (entryDir.exists) {
          await entryDir.delete();
        }
      } catch (error) {
        console.warn(`Failed to delete entry directory ${id}:`, error);
      }
    }

    // Remove from storage
    const allEncrypted = await getAllEncryptedEntries();
    const filtered = allEncrypted.filter((e) => e.id !== id);
    await saveAllEncryptedEntries(filtered);
  },

  /**
   * Save an image to the journal entry's directory
   * Returns the new permanent URI
   */
  async saveImage(tempUri: string, entryId: string): Promise<string> {
    try {
      const entryDir = await ensureJournalDir(entryId);
      const imagesDir = new Directory(entryDir, "images");

      // Ensure images directory exists
      if (!imagesDir.exists) {
        await imagesDir.create();
      }

      // Generate unique filename
      const timestamp = Date.now();
      const extension = tempUri.split(".").pop() || "jpg";
      const filename = `${timestamp}.${extension}`;

      // Create destination file
      const destFile = new File(imagesDir, filename);

      // Copy using the source URI directly
      const sourceFile = new File(tempUri);
      if (sourceFile.exists) {
        await sourceFile.copy(destFile);
        return destFile.uri;
      } else {
        // If source file check fails, return original URI
        // (image picker URIs may not be accessible via File API)
        console.log("Source file not accessible via File API, using original URI");
        return tempUri;
      }
    } catch (error) {
      console.error("Failed to save image, using original URI:", error);
      // Return original URI as fallback
      return tempUri;
    }
  },

  /**
   * Save a voice note to the journal entry's directory
   * Returns the new permanent URI
   */
  async saveVoiceNote(tempUri: string, entryId: string): Promise<string> {
    try {
      const entryDir = await ensureJournalDir(entryId);
      const voiceDir = new Directory(entryDir, "voice");

      // Ensure voice directory exists
      if (!voiceDir.exists) {
        await voiceDir.create();
      }

      // Generate unique filename
      const timestamp = Date.now();
      const extension = tempUri.split(".").pop() || "m4a";
      const filename = `${timestamp}.${extension}`;

      // Create destination file
      const destFile = new File(voiceDir, filename);

      // Copy using the source URI directly
      const sourceFile = new File(tempUri);
      if (sourceFile.exists) {
        await sourceFile.copy(destFile);
        return destFile.uri;
      } else {
        // If source file check fails, return original URI
        console.log("Source file not accessible via File API, using original URI");
        return tempUri;
      }
    } catch (error) {
      console.error("Failed to save voice note, using original URI:", error);
      // Return original URI as fallback
      return tempUri;
    }
  },

  /**
   * Delete a media file
   */
  async deleteMedia(uri: string): Promise<void> {
    try {
      const file = new File(uri);
      if (file.exists) {
        await file.delete();
      }
    } catch (error) {
      console.warn(`Failed to delete media file ${uri}:`, error);
    }
  },

  /**
   * Search entries by title or content
   */
  async searchEntries(query: string): Promise<JournalEntryDisplay[]> {
    const entries = await this.getAllEntries();
    const lowerQuery = query.toLowerCase();

    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(lowerQuery) ||
        entry.content.toLowerCase().includes(lowerQuery)
    );
  },

  /**
   * Get entries within a date range
   */
  async getEntriesByDateRange(
    start: Date,
    end: Date
  ): Promise<JournalEntryDisplay[]> {
    const entries = await this.getAllEntries();

    return entries.filter((entry) => {
      const date = new Date(entry.createdAt);
      return date >= start && date <= end;
    });
  },

  /**
   * Clear all journal entries (for testing or user request)
   */
  async clearAllEntries(): Promise<void> {
    // Delete journal directory
    try {
      const journalDir = new Directory(Paths.document, "journal");
      if (journalDir.exists) {
        await journalDir.delete();
      }
    } catch (error) {
      console.warn("Failed to delete journal directory:", error);
    }

    // Clear storage
    await AsyncStorage.removeItem(STORAGE_KEY);
  },

  /**
   * Get the total count of entries
   */
  async getEntryCount(): Promise<number> {
    const encrypted = await getAllEncryptedEntries();
    return encrypted.length;
  },
};

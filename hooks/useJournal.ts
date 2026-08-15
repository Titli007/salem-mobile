/**
 * useJournal Hook
 *
 * Main data access hook for journal operations.
 * Handles CRUD operations, loading states, and auto-save functionality.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { journalService } from "@/services";
import {
  JournalEntry,
  JournalEntryDisplay,
  UpdateJournalEntry,
} from "@/types/journal";

const AUTO_SAVE_DELAY = 5000; // 5 seconds
const JOURNAL_ENTRIES_KEY = ["journalEntries"] as const;

const formatDateLabel = (dateString: string): string => {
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
};

const htmlToPlainText = (html: string): string => {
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
};

const toDisplayEntry = (entry: JournalEntry): JournalEntryDisplay => ({
  ...entry,
  dateLabel: formatDateLabel(entry.updatedAt),
  preview: htmlToPlainText(entry.content).substring(0, 100),
});

const sortEntries = (entries: JournalEntryDisplay[]) =>
  [...entries].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

interface UseJournalReturn {
  // State
  entries: JournalEntryDisplay[];
  currentEntry: JournalEntry | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  lastSaved: Date | null;
  hasEntries: boolean;

  // Actions
  loadEntries: () => Promise<void>;
  loadEntry: (id: string) => Promise<void>;
  createEntry: (title?: string) => Promise<string>;
  updateEntry: (id: string, updates: UpdateJournalEntry) => Promise<void>;
  deleteEntry: (id: string) => Promise<void>;
  autoSave: (id: string, updates: UpdateJournalEntry) => void;
  clearError: () => void;
  clearCurrentEntry: () => void;
}

export function useJournal(): UseJournalReturn {
  const [currentEntry, setCurrentEntry] = useState<JournalEntry | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const queryClient = useQueryClient();

  // Ref for auto-save timeout
  const autoSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const entriesQuery = useQuery({
    queryKey: JOURNAL_ENTRIES_KEY,
    queryFn: () => journalService.getAllEntries(),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 2,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const { refetch: refetchEntries } = entriesQuery;
  const entries = entriesQuery.data ?? [];
  const isLoading = entriesQuery.isLoading;
  const queryError = entriesQuery.error instanceof Error
    ? entriesQuery.error.message
    : entriesQuery.error
      ? "Failed to load entries. Please try again."
      : null;
  const error = mutationError ?? queryError;

  const loadEntries = useCallback(async () => {
    setMutationError(null);
    await refetchEntries();
  }, [refetchEntries]);

  const loadEntry = useCallback(async (id: string) => {
    setMutationError(null);

    try {
      const entry = await journalService.getEntry(id);
      setCurrentEntry(entry);
    } catch (err) {
      console.error("Failed to load journal entry:", err);
      setMutationError("Failed to load entry. Please try again.");
    }
  }, []);

  const createEntry = useCallback(async (title?: string): Promise<string> => {
    setIsSaving(true);
    setMutationError(null);

    try {
      const entry = await journalService.createEntry({ title });
      setCurrentEntry(entry);
      setLastSaved(new Date());
      queryClient.setQueryData<JournalEntryDisplay[]>(JOURNAL_ENTRIES_KEY, (current = []) =>
        sortEntries([
          toDisplayEntry(entry),
          ...current.filter((item) => item.id !== entry.id),
        ]),
      );
      return entry.id;
    } catch (err) {
      console.error("Failed to create journal entry:", err);
      setMutationError("Failed to create entry. Please try again.");
      throw err;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const updateEntry = useCallback(
    async (id: string, updates: UpdateJournalEntry) => {
      setIsSaving(true);
      setMutationError(null);

      try {
        const updated = await journalService.updateEntry(id, updates);
        setCurrentEntry(updated);
        setLastSaved(new Date());
        queryClient.setQueryData<JournalEntryDisplay[]>(JOURNAL_ENTRIES_KEY, (current = []) =>
          sortEntries([
            toDisplayEntry(updated),
            ...current.filter((item) => item.id !== id),
          ]),
        );
      } catch (err) {
        console.error("Failed to update journal entry:", err);
        setMutationError("Failed to save entry. Please try again.");
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    []
  );

  const deleteEntry = useCallback(async (id: string) => {
    setIsSaving(true);
    setMutationError(null);

    try {
      await journalService.deleteEntry(id);
      queryClient.setQueryData<JournalEntryDisplay[]>(JOURNAL_ENTRIES_KEY, (current = []) =>
        current.filter((item) => item.id !== id),
      );
      setCurrentEntry(null);
    } catch (err) {
      console.error("Failed to delete journal entry:", err);
      setMutationError("Failed to delete entry. Please try again.");
      throw err;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const autoSave = useCallback(
    (id: string, updates: UpdateJournalEntry) => {
      // Clear any existing timeout
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }

      // Set new timeout for auto-save
      autoSaveTimeoutRef.current = setTimeout(async () => {
        try {
          await updateEntry(id, updates);
        } catch (err) {
          // Error already handled in updateEntry
        }
      }, AUTO_SAVE_DELAY);
    },
    [updateEntry]
  );

  const clearError = useCallback(() => {
    setMutationError(null);
  }, []);

  const clearCurrentEntry = useCallback(() => {
    setCurrentEntry(null);
  }, []);

  // Cleanup auto-save timeout on unmount
  useEffect(() => {
    return () => {
      if (autoSaveTimeoutRef.current) {
        clearTimeout(autoSaveTimeoutRef.current);
      }
    };
  }, []);

  return {
    entries,
    currentEntry,
    isLoading,
    isSaving,
    error,
    lastSaved,
    hasEntries: entries.length > 0,
    loadEntries,
    loadEntry,
    createEntry,
    updateEntry,
    deleteEntry,
    autoSave,
    clearError,
    clearCurrentEntry,
  };
}

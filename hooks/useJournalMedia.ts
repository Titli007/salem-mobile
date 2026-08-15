/**
 * useJournalMedia Hook
 *
 * Handles image and voice note management for journal entries.
 * Uses expo-image-picker for images and expo-audio for voice recording/playback.
 */

import { useState, useCallback, useRef, useEffect } from "react";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking, Platform } from "react-native";
import { Audio } from "expo-av";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import {
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  RecordingPresets,
  setAudioModeAsync
} from "expo-audio";
import { journalService } from "@/services";

interface UseJournalMediaReturn {
  // Image operations
  pickImage: (entryId: string) => Promise<string | null>;
  removeImage: (uri: string) => Promise<void>;
  getEditorImageSource: (uri: string) => Promise<string>;
  /** True while a picked image is being resized/recompressed + saved, so the
   * consuming screen can show a "Processing image…" indicator. */
  isProcessingImage: boolean;

  // Voice note operations
  isRecording: boolean;
  isPlaying: boolean;
  recordingDuration: number;
  /** 0..1 progress of the currently playing voice note (0 when nothing playing). */
  playbackProgress: number;
  startRecording: () => Promise<void>;
  stopRecording: (entryId: string) => Promise<string | null>;
  playVoiceNote: (uri: string) => Promise<void>;
  stopPlaying: () => Promise<void>;
  deleteVoiceNote: (uri: string) => Promise<void>;

  // State
  error: string | null;
  clearError: () => void;
}

export function useJournalMedia(): UseJournalMediaReturn {
  const [error, setError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordingStartTime, setRecordingStartTime] = useState<number | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [currentPlayingUri, setCurrentPlayingUri] = useState<string | null>(null);

  // Audio Recorder using expo-audio
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  // Audio Player using expo-audio
  const player = useAudioPlayer(null as any); // Initially empty
  const playerStatus = useAudioPlayerStatus(player);

  const isRecording = recorderState.isRecording;
  const isPlaying = playerStatus.playing;

  // Debug logging for recorder state
  useEffect(() => {
    console.log("🎙️ Recorder state changed:", {
      isRecording: recorderState.isRecording,
      durationMillis: recorderState.durationMillis
    });
  }, [recorderState.isRecording, recorderState.durationMillis]);

  // Debug logging for player state
  useEffect(() => {
    console.log("🎵 Player state changed:", {
      playing: playerStatus.playing,
      isLoaded: playerStatus.isLoaded,
      duration: playerStatus.duration
    });
  }, [playerStatus.playing, playerStatus.isLoaded, playerStatus.duration]);

  // Update recording duration using a simple timer
  useEffect(() => {
    if (recorderState.isRecording && !recordingStartTime) {
      // Just started recording - set start time
      const now = Date.now();
      setRecordingStartTime(now);
      console.log("🕐 Recording started at:", now);
    } else if (!recorderState.isRecording && recordingStartTime) {
      // Stopped recording - clear start time
      setRecordingStartTime(null);
      setRecordingDuration(0);
      console.log("🕐 Recording stopped, clearing timer");
    }
  }, [recorderState.isRecording, recordingStartTime]);

  // Update duration every second while recording
  useEffect(() => {
    let interval: any = null;

    if (isRecording && recordingStartTime) {
      interval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTime) / 1000);
        setRecordingDuration(elapsed);
        console.log("⏱️ Duration updated:", elapsed);
      }, 1000);
    }

    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [isRecording, recordingStartTime]);

  /**
   * Pick an image from the device gallery
   */
  const pickImage = useCallback(
    async (entryId: string): Promise<string | null> => {
      try {
        // Request permissions
        const { status } =
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== "granted") {
          setError("Permission to access photos was denied");
          return null;
        }

        // Launch image picker. quality:1 — we re-compress below to get a
        // predictable output size regardless of source format / PHPicker quirks.
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: false,
          quality: 1,
          selectionLimit: 1,
        });

        console.log("Image picker result:", result.canceled ? "canceled" : "selected");

        if (result.canceled || !result.assets[0]) {
          return null;
        }

        const asset = result.assets[0];
        const tempUri = asset.uri;
        console.log("Selected image URI:", tempUri);

        // Raise the processing flag for the (potentially multi-second on large
        // phone photos) resize/recompress + save so the consumer can show a
        // "Processing image…" indicator. Lowered in finally regardless of
        // success/failure.
        setIsProcessingImage(true);
        try {
          // Always downsize + recompress. Phone photos (e.g. 4032×3024 @ 3-5 MB)
          // were taking too long to open and re-render in the editor. Resizing
          // to a 1200px-wide JPEG at 50% quality typically yields ~100-200 KB
          // while keeping enough detail for the journal preview. Aspect ratio
          // is preserved because we only specify width. HEIC sources naturally
          // convert to JPEG via SaveFormat.JPEG — no separate branch needed.
          const compressed = await manipulateAsync(
            tempUri,
            [{ resize: { width: 1200 } }],
            {
              compress: 0.5,
              format: SaveFormat.JPEG,
            },
          );
          const normalizedUri = compressed.uri;

          const localUri = await journalService.saveImage(normalizedUri, entryId);
          console.log("Saved local image URI:", localUri);

          return localUri;
        } finally {
          setIsProcessingImage(false);
        }
      } catch (err) {
        console.error("Failed to pick image:", err);
        setError("Failed to add image. Please try again.");
        return null;
      }
    },
    []
  );

  /**
   * Remove an image file
   */
  const removeImage = useCallback(async (uri: string): Promise<void> => {
    try {
      await journalService.deleteMedia(uri);
    } catch (err) {
      console.error("Failed to remove image:", err);
      setError("Failed to remove image. Please try again.");
    }
  }, []);

  /**
   * Resolve an image URI that can be safely rendered inside the editor WebView.
   * On iOS real devices, local file URIs can be unreliable inside the WebView,
   * so we embed the image as a data URI instead.
   */
  const getEditorImageSource = useCallback(async (uri: string): Promise<string> => {
    if (!uri) return uri;

    if (Platform.OS !== "ios" || uri.startsWith("data:")) {
      return uri;
    }

    try {
      const file = new File(uri);
      if (!file.exists) {
        return uri;
      }

      const base64 = await file.base64();
      const lowerUri = uri.toLowerCase();
      const mimeType = lowerUri.endsWith(".png")
        ? "image/png"
        : lowerUri.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";

      return `data:${mimeType};base64,${base64}`;
    } catch (err) {
      console.warn("Failed to convert journal image for editor rendering:", err);
      return uri;
    }
  }, []);

  /**
   * Start recording a voice note
   */
  const startRecording = useCallback(async (): Promise<void> => {
    try {
      console.log("🎤 Starting recording...");

      // Check current permission status first
      const { status: currentStatus } = await Audio.getPermissionsAsync();
      console.log("🔐 Current audio permission status:", currentStatus);
      let finalStatus = currentStatus;

      // If not granted, request permission
      if (currentStatus !== "granted") {
        console.log("🔐 Requesting audio permission...");
        const { status: requestedStatus } = await Audio.requestPermissionsAsync();
        finalStatus = requestedStatus;
        console.log("🔐 Requested permission status:", requestedStatus);
      }

      if (finalStatus !== "granted") {
        console.error("🚫 Microphone permission denied");
        setError("Permission to access microphone was denied");
        Alert.alert(
          "Permission Denied",
          "Microphone access is required to use voice input. Please enable it in your device settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() }
          ]
        );
        return;
      }

      // Set audio mode for recording
      console.log("🔧 Setting audio mode for recording...");
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      console.log("✅ Audio mode set successfully");

      // Start recording using expo-audio
      console.log("🎙️ Starting recorder...");
      await recorder.prepareToRecordAsync();
      recorder.record();
      console.log("🎤 Recording started successfully");
    } catch (err) {
      console.error("❌ Failed to start recording:", err);

      // iOS-specific error handling
      if (Platform.OS === 'ios') {
        const errorMessage = (err as any)?.message || (err as any)?.toString?.() || 'Unknown error';
        console.error("🍎 iOS-specific recording error:", errorMessage);

        if (errorMessage.includes('Only one Recording object') || errorMessage.includes('prepared at a given time')) {
          setError("Another recording is in progress. Please stop the current recording first.");
        } else if (errorMessage.includes('record') || errorMessage.includes('audio')) {
          setError("iOS recording failed. Please check microphone permissions and try again.");
        } else if (errorMessage.includes('session') || errorMessage.includes('category')) {
          setError("Audio session error. Please restart the app and try again.");
        } else {
          setError("Failed to start recording. Please try again.");
        }
      } else {
        setError("Failed to start recording. Please try again.");
      }
    }
  }, [recorder]);

  /**
   * Stop recording and save the voice note
   */
  const stopRecording = useCallback(
    async (entryId: string): Promise<string | null> => {
      try {
        console.log("⏹️ Stopping recording...");

        if (!recorderState.isRecording) {
          console.log("⚠️ No active recording to stop");
          return null;
        }

        // Stop the recording
        console.log("� Stopping recorder...");
        await recorder.stop();
        console.log("✅ Recording stopped");

        // Reset audio mode
        try {
          await setAudioModeAsync({
            allowsRecording: false,
          });
          console.log("✅ Audio mode reset");
        } catch (e) {
          console.log("⚠️ Failed to reset audio mode:", e);
        }

        // Get the recording URI
        const tempUri = recorder.uri;
        console.log("📁 Recording URI:", tempUri);

        if (!tempUri) {
          console.error("❌ No URI obtained from recording");
          setError("Recording failed to save. Please try again.");
          return null;
        }

        console.log("💾 Saving voice note to permanent location...");
        const permanentUri = await journalService.saveVoiceNote(
          tempUri,
          entryId
        );
        console.log("✅ Saved voice note URI:", permanentUri);

        return permanentUri;
      } catch (err) {
        console.error("❌ Failed to stop recording:", err);

        // iOS-specific error handling
        if (Platform.OS === 'ios') {
          const errorMessage = (err as any)?.message || (err as any)?.toString?.() || 'Unknown error';
          console.error("🍎 iOS-specific stop recording error:", errorMessage);

          if (errorMessage.includes('file') || errorMessage.includes('uri')) {
            setError("Failed to save recording file. Please try again.");
          } else if (errorMessage.includes('permission')) {
            setError("Permission denied while saving recording. Please check storage permissions.");
          } else {
            setError("Failed to save recording. Please try again.");
          }
        } else {
          setError("Failed to save recording. Please try again.");
        }
        return null;
      }
    },
    [recorder, recorderState.isRecording, recorder.uri]
  );

  /**
   * Play a voice note
   */
  const playVoiceNote = useCallback(async (uri: string): Promise<void> => {
    try {
      console.log("🎵 Playing voice note:", uri);

      // Prevent infinite loops - check if we're already trying to play this URI
      if (isPlayingAudio && currentPlayingUri === uri) {
        console.log("⚠️ Already playing this URI, ignoring duplicate call");
        return;
      }

      // Set playing state
      setIsPlayingAudio(true);
      setCurrentPlayingUri(uri);

      // Stop current playback if any
      if (playerStatus.playing) {
        player.pause();
        player.seekTo(0);
      }

      // Replace the current source
      console.log("🔄 Replacing audio source...");
      player.replace(uri);

      // Wait a moment for the source to load, then play
      setTimeout(() => {
        if (playerStatus.isLoaded) {
          console.log("🎵 Player loaded, playing now");
          player.play();
        } else {
          console.log("⚠️ Player not loaded, but trying to play anyway");
          player.play();
        }

        // Reset playing state after a delay
        setTimeout(() => {
          setIsPlayingAudio(false);
          setCurrentPlayingUri(null);
        }, 1000);
      }, 200);

    } catch (err) {
      console.error("❌ Failed to play voice note:", err);
      setError("Failed to play recording. Please try again.");
      setIsPlayingAudio(false);
      setCurrentPlayingUri(null);
    }
  }, [player, playerStatus.playing, playerStatus.isLoaded, isPlayingAudio, currentPlayingUri]);

  /**
   * Stop voice note playback
   */
  const stopPlaying = useCallback(async (): Promise<void> => {
    try {
      if (playerStatus.playing) {
        console.log("⏹️ Stopping playback...");
        player.pause();
        player.seekTo(0);
        console.log("✅ Playback stopped");
      }
    } catch (err) {
      console.error("❌ Failed to stop playback:", err);
    }
  }, [player, playerStatus.playing]);

  /**
   * Delete a voice note file
   */
  const deleteVoiceNote = useCallback(async (uri: string): Promise<void> => {
    try {
      // Stop current playback if it's this file
      if (playerStatus.playing) {
        stopPlaying();
      }
      await journalService.deleteMedia(uri);
    } catch (err) {
      console.error("❌ Failed to delete voice note:", err);
      setError("Failed to delete recording. Please try again.");
    }
  }, [stopPlaying, playerStatus.playing]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Progress of the currently playing voice note (0..1). Falls back to 0
  // when nothing is loaded or duration is unknown — consumers can render
  // a progress bar that fills as the audio plays.
  const playbackProgress =
    playerStatus.isLoaded && playerStatus.duration > 0
      ? Math.min(1, Math.max(0, playerStatus.currentTime / playerStatus.duration))
      : 0;

  return {
    pickImage,
    removeImage,
    getEditorImageSource,
    isProcessingImage,
    isRecording,
    isPlaying,
    recordingDuration,
    playbackProgress,
    startRecording,
    stopRecording,
    playVoiceNote,
    stopPlaying,
    deleteVoiceNote,
    error,
    clearError,
  };
}

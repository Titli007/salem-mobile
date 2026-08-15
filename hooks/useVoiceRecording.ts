/**
 * useVoiceRecording Hook (Hardened Version)
 *
 * Handles on-device speech recognition using native iOS/Android APIs.
 * Audio NEVER leaves the device - only transcribed text is captured.
 *
 * Uses expo-speech-recognition for native speech-to-text.
 * NOTE: Requires a development build (APK) - won't work in Expo Go.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Alert, Linking, Platform } from "react-native";

// Detect Expo Go (native modules unavailable)
const isExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Conditional import to prevent crash in Expo Go
let ExpoSpeechRecognitionModule: any = null;
let useSpeechRecognitionEvent: any = null;

if (!isExpoGo) {
  try {
    const speechRecognition = require("expo-speech-recognition");
    ExpoSpeechRecognitionModule =
      speechRecognition.ExpoSpeechRecognitionModule;
    useSpeechRecognitionEvent =
      speechRecognition.useSpeechRecognitionEvent;
  } catch (e) {
    console.warn("expo-speech-recognition failed to load:", e);
  }
}

const isNativeModuleAvailable =
  !isExpoGo && ExpoSpeechRecognitionModule !== null;

/**
 * High-level recording lifecycle, decoupled from the engine's `isListening`:
 *  - "idle"   : not in a recording session.
 *  - "active" : user is in a recording session. The engine may briefly drop
 *               and auto-restart underneath (sessionState stays "active" so
 *               the UI doesn't flicker and the 60s cap keeps counting).
 *  - "ended"  : session terminally finished (user stop, 60s cap, no-speech,
 *               or unrecoverable error). Consumers should navigate here.
 */
export type VoiceSessionState = "idle" | "active" | "ended";

/**
 * Why a terminal session ended. `sessionState: "ended"` alone is too coarse —
 * it conflates "user finished a real recording" with "the iOS recognizer never
 * captured anything during cold start." Consumers use this to decide whether to
 * navigate to text review or silently re-arm the orb.
 *  - "user-stop"               : user tapped Stop, hit the 60s cap, or the
 *                                engine ended on its own WITH captured text.
 *  - "no-speech"               : engine reported no-speech (user was silent).
 *  - "engine-empty-cold-start" : burnout / restart-cap with NO text captured —
 *                                the audio session never delivered frames. Do
 *                                NOT navigate; this is the cold-start race.
 *  - "error"                   : terminal engine/network error (or restart
 *                                failure) with no recoverable text.
 */
export type VoiceEndReason =
  | null
  | "user-stop"
  | "no-speech"
  | "engine-empty-cold-start"
  | "error";

interface VoiceRecordingState {
  isListening: boolean;
  transcription: string;
  partialTranscription: string;
  error: string | null;
  isAvailable: boolean;
  sessionState: VoiceSessionState;
  endReason: VoiceEndReason;
}

// iOS SFSpeechRecognizer silently ends recognition after its internal duration
// limit (~12-20s on some devices) even with continuous:true. We auto-restart
// the engine on `end` events so the user perceives a single ~60s session.
// Cap the restart count to prevent runaway in case the engine enters a
// fast-fail loop (e.g., persistent network issue).
//
// This restart workaround is iOS-ONLY. On Android the native SpeechRecognizer
// doesn't have the duration cap; instead it ends on silence, and restarting it
// the moment it ends races its teardown and hangs the engine ("Listening…"
// forever). Android stays alive via `continuous: true` + the long silence
// timeouts below, so it never needs the restart.
const MAX_AUTO_RESTARTS = 10;
// iOS needs a beat to fully release the recognizer + audio session between
// runs; 150ms thrashed on cold start (engine ends instantly, we re-arm before
// iOS is ready, repeat). A slightly longer gap lets each restart actually
// acquire the mic.
const AUTO_RESTART_DELAY_MS = 350;
// Warm-up budget: on a cold start the iOS recognizer can fire a few instant
// empty `end`s before it actually starts capturing. We give the session this
// long (across restarts) to produce ANY text before treating a run of
// instant-empty ends as a real burnout. The old "3 instant strikes" check
// bailed in ~1.5s — too fast for first-launch warm-up on a real device.
const BURNOUT_BUDGET_MS = 60000;

// Android's SpeechRecognizer ends a session after a short silence even with
// `continuous: true`. Pushing these timeouts out to the full session length
// keeps it listening across natural pauses so the user gets one continuous
// ~60s window without us restarting the engine. iOS ignores these.
const ANDROID_SILENCE_MS = 60000;
const ANDROID_INTENT_OPTIONS = {
  EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: ANDROID_SILENCE_MS,
  EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: ANDROID_SILENCE_MS,
} as const;

// On iOS the audio session must be in a recording-capable category when the
// recognizer starts. expo-av's setAudioModeAsync (used for the beep, and by
// the onboarding voice screen) can leave it at allowsRecordingIOS:false, which
// starves SFSpeechRecognizer — the engine then ends at ~0ms and we redirect.
// expo-speech-recognition can own its own session: passing `iosCategory` makes
// it set playAndRecord at start() regardless of what expo-av left behind. This
// is the library's documented remedy for audio-session conflicts.
// Domain vocabulary fed to the recognizer as hints (iOS:
// SFSpeechRecognitionRequest.contextualStrings). These are the Hebrew/spiritual
// terms users commonly speak in reflections — without hints the recognizer maps
// them to phonetically-similar English words. Keep this curated and modest
// (Apple ignores very large lists); extend it from real mis-transcriptions
// rather than guessing.
const SPEECH_CONTEXTUAL_STRINGS = [
  "Shalem",
  "neshama",
  "Shabbat",
  "Torah",
  "Hashem",
  "mitzvah",
  "mitzvot",
  "teshuvah",
  "kavanah",
  "tefillah",
  "emunah",
  "bracha",
  "chesed",
  "parsha",
  "Tehillim",
] as const;

const IOS_START_OPTIONS = {
  iosCategory: {
    category: "playAndRecord",
    categoryOptions: ["defaultToSpeaker", "allowBluetooth"],
  },
  iosTaskHint: "dictation",
  // Keep transcription on-device (audio never leaves the phone — see file
  // header). Trades a little accuracy vs Apple's server models for privacy +
  // offline support. NOTE: requires the en-US on-device model to be present
  // (true on modern iOS); if a device lacks it, start() can fail.
  requiresOnDeviceRecognition: true,
  contextualStrings: [...SPEECH_CONTEXTUAL_STRINGS],
} as const;

const buildStartOptions = (language: string) => ({
  lang: language,
  interimResults: true,
  continuous: true,
  // Punctuate free-form reflections so they read as sentences, not a run-on.
  // iOS 16+ (SFSpeechRecognitionRequest.addsPunctuation); on Android this maps
  // to EXTRA_ENABLE_FORMATTING and degrades gracefully where unsupported.
  addsPunctuation: true,
  ...(Platform.OS === "android"
    ? { androidIntentOptions: ANDROID_INTENT_OPTIONS }
    : IOS_START_OPTIONS),
});

const useNoOpSpeechEvent = (_event: string, _callback: any) => { };

const normalize = (text: string) =>
  text.toLowerCase().replace(/[^\w\s]/g, "").trim();

// [VoiceDiag] TEMP instrumentation — counts live hook instances so we can tell
// whether two `auto-restart 1/10` lines come from one instance or two. Remove
// once the 0ms cold-start failure is diagnosed.
let voiceHookInstanceCount = 0;

export function useVoiceRecording() {
  // [VoiceDiag] TEMP — stable per-instance id (lazy init so it isn't bumped on
  // every render).
  const instanceIdRef = useRef<number | null>(null);
  if (instanceIdRef.current === null) {
    instanceIdRef.current = ++voiceHookInstanceCount;
  }
  const diagId = instanceIdRef.current;

  const [state, setState] = useState<VoiceRecordingState>({
    isListening: false,
    transcription: "",
    partialTranscription: "",
    error: isNativeModuleAvailable
      ? null
      : "Voice recording requires the built APK.",
    isAvailable: isNativeModuleAvailable,
    sessionState: "idle",
    endReason: null,
  });

  const isMounted = useRef(true);

  // Transition guards (prevent race conditions)
  const isStartingRef = useRef(false);
  const isStoppingRef = useRef(false);
  // True from the defensive `abort()` at the top of startListening until the
  // real engine emits `start`. The `end` (and `aborted` error) that abort
  // produces is teardown of the previous run, not a real session end — this
  // flag lets the `end` handler ignore it instead of spuriously auto-restarting.
  // Can't reuse isStartingRef: the `aborted` error clears that before the
  // phantom `end` fires.
  const isHardResettingRef = useRef(false);

  // Session-level tracking, used by the `end` handler to decide whether to
  // auto-restart the engine (Bug 1: long-dictation cutoff) or finalize the
  // session. Reset on startListening; flipped by stopListening/cancelListening
  // and by terminal errors.
  const userRequestedStopRef = useRef(false);
  const lastTerminalErrorRef = useRef<string | null>(null);
  const restartCountRef = useRef(0);
  const currentLanguageRef = useRef<string>("en-US");
  // Timestamp of the most recent native `start` event. Used to detect
  // "burnout" — an engine that ends within a few hundred ms of starting
  // and never captures text means the audio session is broken (iOS
  // Simulator, mic claimed by another process, denied permission slipping
  // through). Without a guard we'd auto-restart MAX_AUTO_RESTARTS times in
  // ~1.5s and silently navigate the user away.
  const lastStartAtMsRef = useRef<number>(0);
  // Timestamp of the FIRST native `start` of the current session (not reset
  // across auto-restarts). Burnout is judged against this: if the session has
  // been trying for longer than BURNOUT_BUDGET_MS and still has no text, the
  // engine genuinely isn't capturing (broken audio session) and we finalize.
  // Time-based instead of a strike count so iOS first-launch warm-up — which
  // can fire a few instant-empty ends before it starts working — gets room.
  const sessionFirstStartAtMsRef = useRef<number>(0);

  // Final segment tracking
  const finalizedSegmentCount = useRef(0);
  const accumulatedFinalText = useRef("");
  // The most recent live interim transcript for the CURRENT recognizer run that
  // has not yet been committed via a final `result` event. If an iOS run ends
  // (its internal duration limit) and auto-restarts WITHOUT first emitting a
  // final, we flush this in the `end` handler so that run's words aren't lost.
  // Cleared whenever a final result commits.
  const lastFlushedInterimRef = useRef("");

  const useEventHook = isNativeModuleAvailable
    ? useSpeechRecognitionEvent
    : useNoOpSpeechEvent;

  useEffect(() => {
    if (!isNativeModuleAvailable) return;

    // [VoiceDiag] TEMP
    console.log(
      `[VoiceDiag] hook instance #${diagId} MOUNTED (live count=${voiceHookInstanceCount})`,
    );

    setState((prev) => ({ ...prev, isAvailable: true }));

    return () => {
      // [VoiceDiag] TEMP
      console.log(`[VoiceDiag] hook instance #${diagId} UNMOUNTED`);
      isMounted.current = false;

      try {
        ExpoSpeechRecognitionModule.abort();
      } catch { }

      // Reset internal refs
      finalizedSegmentCount.current = 0;
      accumulatedFinalText.current = "";
      lastFlushedInterimRef.current = "";
      isStartingRef.current = false;
      isStoppingRef.current = false;
    };
  }, []);

  useEventHook("start", () => {
    if (!isMounted.current) return;

    isStartingRef.current = false;
    // The real engine has started — we're past the defensive-abort teardown,
    // so stop suppressing `end` events.
    isHardResettingRef.current = false;
    const nowMs = Date.now();
    lastStartAtMsRef.current = nowMs;
    if (sessionFirstStartAtMsRef.current === 0) {
      sessionFirstStartAtMsRef.current = nowMs;
    }

    setState((prev) => ({
      ...prev,
      isListening: true,
      error: null,
    }));
  });

  useEventHook("end", () => {
    if (!isMounted.current) return;

    // Ignore the `end` that fires from the defensive `abort()` at the top of
    // startListening — it's the teardown of the previous/aborted run, not a
    // real session end. Without this guard that phantom end triggers a spurious
    // auto-restart which races startListening's own start() — seen in logs as
    // an `aborted` error followed by `elapsed 0ms` / `auto-restart 1/10`.
    if (isHardResettingRef.current) return;

    isStoppingRef.current = false;

    // Burnout detection — TIME-BASED. If the session has been trying for
    // longer than BURNOUT_BUDGET_MS and still captured no text, the audio
    // session genuinely isn't delivering frames (mic locked, denied
    // permission slipping through, dead session) → finalize instead of
    // looping. But within the budget we keep auto-restarting, which is what
    // gives the iOS cold-start recognizer room to warm up across a few
    // instant-empty ends instead of bailing to /text in ~1.5s.
    const sessionElapsedMs = sessionFirstStartAtMsRef.current
      ? Date.now() - sessionFirstStartAtMsRef.current
      : 0;
    const isBurnoutEnd =
      sessionFirstStartAtMsRef.current > 0 &&
      sessionElapsedMs > BURNOUT_BUDGET_MS &&
      !accumulatedFinalText.current;

    // Decide: should we silently auto-restart, or is this a terminal end?
    // Auto-restart fires when the native engine ended on its own (its
    // internal duration limit kicked in) and the user is still mid-session.
    // iOS ONLY — on Android the restart races the recognizer teardown and
    // hangs the engine; Android stays alive via continuous + long silence
    // timeouts and treats `end` as a genuine session end.
    const shouldAutoRestart =
      Platform.OS === "ios" &&
      !userRequestedStopRef.current &&
      lastTerminalErrorRef.current === null &&
      restartCountRef.current < MAX_AUTO_RESTARTS &&
      !isBurnoutEnd;

    if (shouldAutoRestart) {
      restartCountRef.current += 1;
      // Flush this run's uncommitted interim before the recognizer restarts.
      // iOS sometimes ends a run (duration limit) without emitting a final
      // `result`; the next run's interim starts empty, so without this the
      // words spoken in the just-ended run would be dropped — the root cause of
      // "only the last ~15s came back". appendFinalText de-dupes if a final did
      // already land.
      if (lastFlushedInterimRef.current) {
        appendFinalText(lastFlushedInterimRef.current);
        lastFlushedInterimRef.current = "";
        setState((prev) => ({
          ...prev,
          transcription: accumulatedFinalText.current,
          partialTranscription: "",
        }));
      }
      console.log(
        `[VoiceRecording] engine ended prematurely (elapsed ${sessionElapsedMs}ms, hasText=${!!accumulatedFinalText.current}); auto-restart ${restartCountRef.current}/${MAX_AUTO_RESTARTS}`,
      );
      // Brief gap so iOS releases the recognizer cleanly before we re-arm.
      // accumulatedFinalText is intentionally NOT reset — we want the
      // transcription to span the entire ~60s session across restarts.
      setTimeout(() => {
        if (!isMounted.current) return;
        // User may have called stop during the gap; respect that.
        if (userRequestedStopRef.current) return;
        try {
          ExpoSpeechRecognitionModule.start(
            buildStartOptions(currentLanguageRef.current),
          );
        } catch (e) {
          console.warn("[VoiceRecording] auto-restart failed:", e);
          setState((prev) => ({
            ...prev,
            isListening: false,
            sessionState: "ended",
            endReason: "error",
          }));
        }
      }, AUTO_RESTART_DELAY_MS);
      // Keep isListening true visually so the orb doesn't flicker during
      // the brief ~150ms restart gap. Session stays "active".
      return;
    }

    // Terminal end (user stopped, terminal error, or restart cap hit).
    // Flush any uncommitted interim from the final run first so the last words
    // spoken (which may never have been finalized before abort/stop) are kept.
    if (lastFlushedInterimRef.current) {
      appendFinalText(lastFlushedInterimRef.current);
      lastFlushedInterimRef.current = "";
    }

    // Classify WHY it ended so the consumer can distinguish a real recording
    // from an iOS cold-start engine that never captured a single frame.
    setState((prev) => {
      if (prev.sessionState !== "active") return prev;

      let endReason: VoiceEndReason;
      if (userRequestedStopRef.current) {
        // User Stop tap or 60s cap — navigate even if no text was captured.
        endReason = "user-stop";
      } else if (lastTerminalErrorRef.current === "no-speech") {
        endReason = "no-speech";
      } else if (lastTerminalErrorRef.current) {
        endReason = "error";
      } else if (!accumulatedFinalText.current) {
        // Engine ended on its own (burnout budget or restart cap) and never
        // produced any text: the audio session was never delivering frames.
        // This is the cold-start race — consumer should re-arm, not navigate.
        endReason = "engine-empty-cold-start";
      } else {
        // Engine ended on its own but we DID capture text — treat as a
        // completed recording.
        endReason = "user-stop";
      }

      return {
        ...prev,
        isListening: false,
        sessionState: "ended",
        endReason,
        // Surface the flushed final text (includes the last run's interim).
        transcription: accumulatedFinalText.current,
        partialTranscription: "",
      };
    });
  });

  // Append a finalized chunk of text to the session-spanning transcript,
  // de-duplicating against what we already have. Shared by the `result` handler
  // (normal final events) and the `end` handler (flushing the last interim of a
  // run that auto-restarts before emitting its own final). Returns the new
  // accumulated value.
  const appendFinalText = useCallback((chunk: string) => {
    const newText = chunk.trim();
    if (!newText) return accumulatedFinalText.current;

    if (accumulatedFinalText.current) {
      const normalizedAccumulated = normalize(accumulatedFinalText.current);
      const normalizedNew = normalize(newText);
      // Skip if the engine re-sent the tail we already have (common on iOS
      // where a run's final repeats its last interim).
      if (!normalizedAccumulated.endsWith(normalizedNew)) {
        accumulatedFinalText.current =
          `${accumulatedFinalText.current} ${newText}`.trim();
      }
    } else {
      accumulatedFinalText.current = newText;
    }
    return accumulatedFinalText.current;
  }, []);

  useEventHook("result", (event: any) => {
    if (!isMounted.current || !event?.results?.length) return;

    // IMPORTANT: `event.results` is the n-best list of ALTERNATIVE hypotheses
    // for the SAME utterance — index 0 is the most confident; they are NOT
    // sequential time segments. `isFinal` lives on the EVENT, not on each
    // result item (see expo-speech-recognition's ExpoSpeechRecognitionResultEvent).
    //
    // The previous implementation read `result.isFinal` per item (always
    // undefined) and treated `index` as a segment counter, so finalized text
    // was NEVER accumulated — only the live interim of the current recognizer
    // run survived. On iOS the engine ends every ~15-20s and auto-restarts,
    // resetting that interim; on Android each utterance finalizes and clears
    // it. Net effect: a 60s recording returned only its last ~15s. We now read
    // the best alternative + the event-level isFinal and accumulate finals
    // across the whole session.
    const best = (event.results[0]?.transcript || "").trim();
    if (!best) return;

    if (event.isFinal) {
      // Track the last finalized interim so the `end` handler doesn't re-flush
      // text we've already committed.
      lastFlushedInterimRef.current = "";
      const accumulated = appendFinalText(best);
      setState((prev) => ({
        ...prev,
        transcription: accumulated,
        partialTranscription: "",
      }));
    } else {
      // Live interim for the current run. Remember it so that if this run ends
      // (auto-restart) WITHOUT emitting a final, the `end` handler can flush it
      // and we don't lose this run's words.
      lastFlushedInterimRef.current = best;
      setState((prev) => ({
        ...prev,
        // Show committed finals + the current live interim so the on-screen
        // text reflects the full session, not just this run.
        transcription: accumulatedFinalText.current,
        partialTranscription: best,
      }));
    }
  });

  useEventHook("error", (event: any) => {
    if (!isMounted.current) return;

    const errorText = event?.error || "";

    // [VoiceDiag] TEMP — the raw iOS error is the missing piece for the 0ms
    // cold-start failure. Log the full event so we see the SFSpeechRecognizer
    // / audio-engine error code, not just our remapped state.
    console.log(
      `[VoiceDiag] #${diagId} error event:`,
      errorText,
      "| message:",
      event?.message,
      "| raw:",
      JSON.stringify(event),
    );


    isStartingRef.current = false;
    isStoppingRef.current = false;

    // `aborted` / `canceled` are emitted as a side effect of our OWN
    // `ExpoSpeechRecognitionModule.abort()` calls (the defensive one at
    // the top of startListening, and the explicit one in stopListening).
    // They're internal control flow — never user-facing. Swallow them
    // so the screen's error banner doesn't flash "aborted" right before
    // a new session starts. Don't set lastTerminalErrorRef either; the
    // user-stop path is already tracked via userRequestedStopRef, and
    // startListening resets these on its next run.
    if (errorText === "aborted" || errorText === "canceled") {
      setState((prev) => ({ ...prev, isListening: false }));
      return;
    }

    // All errors that reach this handler should be treated as terminal —
    // set lastTerminalErrorRef so the `end` event handler (which fires after
    // the error) routes to terminal-end instead of auto-restart.

    // Silence (no-speech) shouldn't surface as an error toast — user just
    // tapped the orb without speaking.
    if (errorText === "no-speech") {
      // iOS COLD START: on the first listen the recognizer can fire `no-speech`
      // within a few hundred ms — before it's actually capturing audio and
      // before the user has had a chance to speak (observed at ~235ms). Treating
      // that as terminal bails straight to /text on first visit. So while we're
      // still inside the warm-up budget with no text yet, DON'T mark it terminal
      // — leave lastTerminalErrorRef null so the `end` handler auto-restarts and
      // the user keeps seeing "Listening…". Only once the budget has elapsed
      // (genuine silence) does no-speech become terminal → navigate to review.
      const sessionElapsedMs = sessionFirstStartAtMsRef.current
        ? Date.now() - sessionFirstStartAtMsRef.current
        : 0;
      const inWarmupWindow =
        Platform.OS === "ios" &&
        !userRequestedStopRef.current &&
        !accumulatedFinalText.current &&
        restartCountRef.current < MAX_AUTO_RESTARTS &&
        (sessionFirstStartAtMsRef.current === 0 ||
          sessionElapsedMs < BURNOUT_BUDGET_MS);

      if (inWarmupWindow) {
        setState((prev) => ({ ...prev, isListening: false }));
        return;
      }

      // Genuine silence (or Android): terminal — the screen navigates the user
      // to text review (Bug 2).
      lastTerminalErrorRef.current = "no-speech";
      setState((prev) => ({ ...prev, isListening: false }));
      return;
    }

    // Network failures: surface visibly. Also terminal — don't loop-restart
    // on a flaky connection.
    if (errorText === "network") {
      lastTerminalErrorRef.current = "network";
      setState((prev) => ({
        ...prev,
        error: "Couldn't reach the speech service. Check your connection and try again.",
        isListening: false,
      }));
      return;
    }

    // Any other error is also terminal.
    lastTerminalErrorRef.current = errorText || "unknown";
    setState((prev) => ({
      ...prev,
      error: errorText || "Speech recognition failed",
      isListening: false,
    }));
  });

  /**
   * Resolve the mic + speech-recognition permissions WITHOUT starting the
   * engine. Exposed so the screen can trigger the iOS permission dialogs
   * before playing the beep / showing recording UI. The internal
   * `startListening` still does its own defensive check, so calling this
   * is optional — but recommended for any flow that has user-visible side
   * effects (sounds, animations) that should only fire on grant.
   */
  const requestPermissions = useCallback(async (): Promise<{
    granted: boolean;
    reason?: "unavailable" | "microphone" | "speech";
  }> => {
    if (!isNativeModuleAvailable) {
      return { granted: false, reason: "unavailable" };
    }

    // Mic and speech-recognition permission requests are INDEPENDENT — the
    // speech request doesn't consume the mic result, it's a separate native
    // authorization. Resolving them in parallel halves the worst-case dialog
    // wait (each native resolution can take ~1-3s) so the tap-time spinner in
    // recording.tsx clears sooner. We still report a precise failure reason by
    // inspecting each settled result independently below.
    try {
      const hasSpeechRequest = !!ExpoSpeechRecognitionModule?.requestPermissionsAsync;

      const resolveMic = (async () => {
        const current =
          await ExpoSpeechRecognitionModule.getMicrophonePermissionsAsync();
        let micStatus = current.status;
        if (micStatus !== "granted") {
          const requested =
            await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
          micStatus = requested.status;
        }
        return micStatus === "granted";
      })();

      const resolveSpeech = (async () => {
        if (!hasSpeechRequest) return true;
        const speech =
          await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        return speech.granted ?? speech.status === "granted";
      })();

      const [micResult, speechResult] = await Promise.allSettled([
        resolveMic,
        resolveSpeech,
      ]);

      if (micResult.status === "rejected" || micResult.value !== true) {
        if (micResult.status === "rejected") {
          console.warn(
            "[VoiceRecording] mic permission check failed:",
            micResult.reason,
          );
        }
        return { granted: false, reason: "microphone" };
      }

      if (speechResult.status === "rejected" || speechResult.value !== true) {
        if (speechResult.status === "rejected") {
          console.warn(
            "[VoiceRecording] speech permission check failed:",
            speechResult.reason,
          );
        }
        return { granted: false, reason: "speech" };
      }
    } catch (e) {
      console.warn("[VoiceRecording] permission check failed:", e);
      return { granted: false, reason: "microphone" };
    }

    return { granted: true };
  }, []);

  const startListening = useCallback(
    async (language: string = "en-US") => {
      if (!isNativeModuleAvailable) {
        setState((prev) => ({
          ...prev,
          error: "Voice recording requires the built APK.",
        }));
        return;
      }

      // [VoiceDiag] TEMP — every startListening entry, with the guard state, so
      // two `1/10`s can be traced to two calls vs. two instances.
      console.log(
        `[VoiceDiag] #${diagId} startListening() called — isStartingRef=${isStartingRef.current} state.isListening=${state.isListening}`,
      );

      // Prevent double start or race condition
      if (isStartingRef.current || state.isListening) return;

      isStartingRef.current = true;

      try {
        // 🔥 HARD RESET native engine before starting new session. Mark the
        // hard-reset window so the `end` this abort emits is ignored by the end
        // handler (cleared in the `start` event once the real engine begins).
        isHardResettingRef.current = true;

        try {
          ExpoSpeechRecognitionModule.abort();
        } catch { }

        // Give native layer time to tear down previous recognizer
        await new Promise((res) => setTimeout(res, 300));

        // Reset session-level refs at the start of a fresh session. These
        // are intentionally NOT reset during auto-restarts (the `end`-handler
        // path) so the same session can span multiple native recognizer runs.
        userRequestedStopRef.current = false;
        lastTerminalErrorRef.current = null;
        restartCountRef.current = 0;
        lastStartAtMsRef.current = 0;
        sessionFirstStartAtMsRef.current = 0;
        currentLanguageRef.current = language;

        // Reset tracking refs
        finalizedSegmentCount.current = 0;
        accumulatedFinalText.current = "";
        lastFlushedInterimRef.current = "";

        setState((prev) => ({
          ...prev,
          error: null,
          transcription: "",
          partialTranscription: "",
          sessionState: "active",
          endReason: null,
        }));

        // ---- Permission Handling ----
        const { status } =
          await ExpoSpeechRecognitionModule.getMicrophonePermissionsAsync();
        let finalStatus = status;

        if (status !== "granted") {
          const request =
            await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
          finalStatus = request.status;
        }

        if (finalStatus !== "granted") {
          isStartingRef.current = false;

          setState((prev) => ({
            ...prev,
            error: "Microphone permission denied",
            isListening: false,
          }));

          Alert.alert(
            "Permission Required",
            "Microphone access is required for voice input.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: () => Linking.openSettings() },
            ]
          );

          return;
        }

        // ---- Speech Recognition Permission ----
        if (ExpoSpeechRecognitionModule?.requestPermissionsAsync) {
          const speechPermission =
            await ExpoSpeechRecognitionModule.requestPermissionsAsync();

          const speechGranted =
            speechPermission.granted ?? speechPermission.status === "granted";

          if (!speechGranted) {
            isStartingRef.current = false;

            setState((prev) => ({
              ...prev,
              error: "Speech recognition permission denied",
              isListening: false,
            }));

            Alert.alert(
              "Permission Required",
              Platform.OS === "ios"
                ? "Speech recognition access is needed to start recording."
                : "Please enable speech recognition to use voice input.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Open Settings",
                  onPress: () => Linking.openSettings(),
                },
              ]
            );

            return;
          }
        }

        // ---- iOS: force a recording-capable audio session ----
        // The `iosCategory` start option alone did NOT reconfigure the live
        // session on device (engine kept ending at ~0ms because expo-av had
        // left it at allowsRecordingIOS:false). Set the category AND activate
        // the shared session explicitly right before start so SFSpeechRecognizer
        // is guaranteed a live playAndRecord session regardless of what expo-av
        // (the beep / onboarding voice screen) configured.
        if (Platform.OS === "ios") {
          try {
            // Deactivate the shared session FIRST. There is one AVAudioSession
            // per app; if another framework (expo-av — used by the onboarding
            // voice screen and journal media) left it ACTIVE in a playback-only
            // category, setting playAndRecord on the live session is rejected
            // and the recognizer's audio engine ends at ~0ms. Tearing it down
            // before reconfiguring guarantees a clean recording-capable session
            // regardless of who held it last.
            ExpoSpeechRecognitionModule.setAudioSessionActiveIOS?.(false);
            ExpoSpeechRecognitionModule.setCategoryIOS?.({
              category: "playAndRecord",
              categoryOptions: ["defaultToSpeaker", "allowBluetooth"],
              // `default` per the expo-speech-recognition docs/examples — the
              // previous "measurement" mode reduces input gain and isn't the
              // recommended setting for dictation (we pass iosTaskHint:
              // "dictation" separately).
              mode: "default",
            });
            ExpoSpeechRecognitionModule.setAudioSessionActiveIOS?.(true);

            // [VoiceDiag] TEMP — read back what the live session ACTUALLY is
            // after our reconfigure. If this isn't playAndRecord, the session
            // fix isn't taking effect (expo-av still owns it / call rejected).
            try {
              const liveSession =
                ExpoSpeechRecognitionModule.getAudioSessionCategoryAndOptionsIOS?.();
              console.log(
                `[VoiceDiag] #${diagId} live session BEFORE start:`,
                JSON.stringify(liveSession),
              );
            } catch (readErr) {
              console.log(
                `[VoiceDiag] #${diagId} getAudioSessionCategoryAndOptionsIOS failed:`,
                readErr,
              );
            }
          } catch (sessionErr) {
            console.warn(
              "[VoiceRecording] iOS audio session activation failed",
              sessionErr,
            );
          }
        }

        // ---- Start Recognition ----
        // [VoiceDiag] TEMP
        console.log(`[VoiceDiag] #${diagId} ExpoSpeechRecognitionModule.start()`);
        ExpoSpeechRecognitionModule.start(buildStartOptions(language));
      } catch (e: any) {
        isStartingRef.current = false;

        setState((prev) => ({
          ...prev,
          error: e?.message || "Failed to start voice recognition",
          isListening: false,
        }));
      }
    },
    [state.isListening]
  );

  const stopListening = useCallback(async () => {
    if (!isNativeModuleAvailable) return;
    if (isStoppingRef.current) return;

    // Mark user intent BEFORE aborting so the `end` event handler (which
    // fires after abort) takes the terminal-end path instead of auto-restart.
    userRequestedStopRef.current = true;

    if (!state.isListening) {
      // Engine already stopped (terminal error landed first). Still flip
      // sessionState to "ended" so the consumer's effect runs.
      setState((prev) =>
        prev.sessionState === "active"
          ? { ...prev, sessionState: "ended", endReason: "user-stop" }
          : prev,
      );
      return;
    }

    isStoppingRef.current = true;

    try {
      // Use abort instead of stop to fully reset engine.
      // Do NOT reset accumulatedFinalText here — the consumer reads
      // `transcription` right after stopListening to navigate. Reset happens
      // at the start of the next session via startListening.
      ExpoSpeechRecognitionModule.abort();
    } catch (e: any) {
      setState((prev) => ({
        ...prev,
        error: e?.message || "Failed to stop voice recognition",
        sessionState: "ended", // ensure UI unblocks even on abort failure
        endReason: "user-stop",
      }));
    } finally {
      isStoppingRef.current = false;
    }
  }, [state.isListening]);

  const cancelListening = useCallback(async () => {
    if (!isNativeModuleAvailable) return;

    // Cancel = discard transcription AND end session. Different from
    // stopListening which keeps the transcription for the consumer.
    userRequestedStopRef.current = true;

    try {
      ExpoSpeechRecognitionModule.abort();

      finalizedSegmentCount.current = 0;
      accumulatedFinalText.current = "";
      lastFlushedInterimRef.current = "";
      isStartingRef.current = false;
      isStoppingRef.current = false;

      setState((prev) => ({
        ...prev,
        isListening: false,
        partialTranscription: "",
        sessionState: "idle",
        endReason: null,
      }));
    } catch (e: any) {
      setState((prev) => ({
        ...prev,
        error: e?.message || "Failed to cancel voice recognition",
        sessionState: "idle",
        endReason: null,
      }));
    }
  }, []);

  const reset = useCallback(() => {
    userRequestedStopRef.current = false;
    lastTerminalErrorRef.current = null;
    restartCountRef.current = 0;
    finalizedSegmentCount.current = 0;
    accumulatedFinalText.current = "";
    lastFlushedInterimRef.current = "";
    isStartingRef.current = false;
    isStoppingRef.current = false;

    setState((prev) => ({
      ...prev,
      transcription: "",
      partialTranscription: "",
      sessionState: "idle",
      endReason: null,
      error: isNativeModuleAvailable
        ? null
        : "Voice recording requires the built APK.",
    }));
  }, []);

  const getCurrentText = useCallback(() => {
    return state.transcription || state.partialTranscription;
  }, [state.transcription, state.partialTranscription]);

  return {
    isListening: state.isListening,
    sessionState: state.sessionState,
    endReason: state.endReason,
    transcription: state.transcription,
    partialTranscription: state.partialTranscription,
    error: state.error,
    isAvailable: state.isAvailable,
    currentText: getCurrentText(),
    hasTranscription: state.transcription.length > 0,
    startListening,
    stopListening,
    cancelListening,
    requestPermissions,
    reset,
  };
}
import { create } from "zustand";
import * as FileSystem from "expo-file-system/legacy";
import { Audio } from "expo-av";
import AsyncStorage from "@react-native-async-storage/async-storage";
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Event,
  RepeatMode,
  State,
  type PlaybackActiveTrackChangedEvent,
  type PlaybackQueueEndedEvent,
  type PlaybackState,
  type Track,
} from "react-native-track-player";
import type { EmitterSubscription } from "react-native";
import { reflectionService } from "@/services/reflectionService";
import { BRAND } from '@/constants/brand';

const STORY_TRACK_ID = "reflection-story";
const BRIDGE_TRACK_ID = "reflection-bridge";
const MERGED_TRACK_ID = "reflection-merged";
const fileSystemAny = FileSystem as any;
const AUDIO_CACHE_DIR = `${fileSystemAny.documentDirectory || fileSystemAny.cacheDirectory || ""}reflection-audio/`;
const PLAYBACK_PROGRESS_STORAGE_KEY = "reflection-playback-progress-v1";

export type ReflectionPlaybackPhase =
  | "idle"
  | "starting"
  | "playing"
  | "paused"
  | "generating_bridge"
  | "ended"
  | "error";

export interface StartReflectionPlaybackParams {
  reflectionId: string;
  voiceId: string;
  storyAudioUrl: string;
  bridgeAudioUrl?: string | null;
  title?: string;
  artist?: string;
}

export interface ReflectionPlaylistItem {
  id: "story" | "bridge";
  title: string;
  status: "ready" | "pending" | "failed";
  isActive: boolean;
}

interface ReflectionPlayerState {
  reflectionId: string | null;
  voiceId: string | null;
  phase: ReflectionPlaybackPhase;
  playbackState: State;
  activeTrack: "story" | "bridge" | null;
  position: number;
  buffered: number;
  storyDuration: number;
  bridgeDuration: number;
  totalDuration: number;
  hasBridgeTrack: boolean;
  isBridgeGenerating: boolean;
  isWaitingForBridge: boolean;
  bridgeGenerationFailed: boolean;
  isMergedPlayback: boolean;
  pendingBridgeSeekSeconds: number | null;
  title: string;
  artist: string;
  playbackRate: number;
  error: string | null;
  // True once TrackPlayer.setupPlayer() (inside ensurePlayerReady) has
  // completed at least once. The UI uses this to keep the Play button
  // disabled / spinning until the native audio engine is actually ready,
  // since setupPlayer can still be running while the screen is interactive.
  isPlayerReady: boolean;
}

const INITIAL_STATE: ReflectionPlayerState = {
  reflectionId: null,
  voiceId: null,
  phase: "idle",
  playbackState: State.None,
  activeTrack: null,
  position: 0,
  buffered: 0,
  storyDuration: 0,
  bridgeDuration: 0,
  totalDuration: 0,
  hasBridgeTrack: false,
  isBridgeGenerating: false,
  isWaitingForBridge: false,
  bridgeGenerationFailed: false,
  isMergedPlayback: false,
  pendingBridgeSeekSeconds: null,
  title: "Reflection Audio",
  artist: BRAND.name,
  playbackRate: 1,
  error: null,
  isPlayerReady: false,
};

export const useReflectionPlayerStore = create<ReflectionPlayerState>(() => ({
  ...INITIAL_STATE,
}));

const toErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};

const mapPlaybackStateToPhase = (
  playbackState: State,
  isWaitingForBridge: boolean,
): ReflectionPlaybackPhase => {
  if (isWaitingForBridge) return "generating_bridge";

  switch (playbackState) {
    case State.Playing:
      return "playing";
    case State.Paused:
    case State.Ready:
      return "paused";
    case State.Ended:
      return "ended";
    case State.Error:
      return "error";
    case State.Loading:
    case State.Buffering:
      return "starting";
    default:
      return "idle";
  }
};

class ReflectionPlayerServiceClass {
  private isPlayerInitialized = false;
  private subscriptions: EmitterSubscription[] = [];
  private sessionToken = 0;
  private bridgeGenerationPromise: Promise<void> | null = null;
  private mergedWarmupPromises = new Map<string, Promise<void>>();
  private prefetchPromises = new Map<string, Promise<string>>();
  private lastPersistedSecondBySessionKey = new Map<string, number>();
  private bridgePositionBaseSeconds = 0;

  private setState(partial: Partial<ReflectionPlayerState>) {
    useReflectionPlayerStore.setState(partial);
  }

  private getState() {
    return useReflectionPlayerStore.getState();
  }

  private clearListeners() {
    this.subscriptions.forEach((subscription) => subscription.remove());
    this.subscriptions = [];
  }

  private getLocalAudioPath(
    reflectionId: string,
    voiceId: string,
    type: "story" | "bridge" | "merged",
  ) {
    return `${AUDIO_CACHE_DIR}${reflectionId}_${voiceId}_${type}.mp3`;
  }

  private getReflectionVoiceKey(reflectionId: string, voiceId: string) {
    return `${reflectionId}_${voiceId}`;
  }

  private async readSavedProgressMap(): Promise<Record<string, number>> {
    try {
      const raw = await AsyncStorage.getItem(PLAYBACK_PROGRESS_STORAGE_KEY);
      if (!raw) return {};

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return {};
      return parsed as Record<string, number>;
    } catch (error) {
      return {};
    }
  }

  private async writeSavedProgressMap(progressMap: Record<string, number>) {
    try {
      await AsyncStorage.setItem(
        PLAYBACK_PROGRESS_STORAGE_KEY,
        JSON.stringify(progressMap),
      );
    } catch (error) {
      // Ignore persistence errors
    }
  }

  private async saveProgressPosition(
    reflectionId: string,
    voiceId: string,
    positionSeconds: number,
  ) {
    const normalizedPosition = Math.max(0, positionSeconds);
    const flooredSecond = Math.floor(normalizedPosition);
    const sessionKey = this.getReflectionVoiceKey(reflectionId, voiceId);
    const lastPersisted = this.lastPersistedSecondBySessionKey.get(sessionKey);

    if (lastPersisted === flooredSecond) {
      return;
    }

    this.lastPersistedSecondBySessionKey.set(sessionKey, flooredSecond);

    const progressMap = await this.readSavedProgressMap();
    progressMap[sessionKey] = normalizedPosition;
    await this.writeSavedProgressMap(progressMap);
  }

  private async getSavedProgressPosition(
    reflectionId: string,
    voiceId: string,
  ): Promise<number | null> {
    const sessionKey = this.getReflectionVoiceKey(reflectionId, voiceId);
    const progressMap = await this.readSavedProgressMap();
    const value = progressMap[sessionKey];

    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      return null;
    }

    return value;
  }

  private async clearSavedProgressPosition(
    reflectionId: string,
    voiceId: string,
  ) {
    const sessionKey = this.getReflectionVoiceKey(reflectionId, voiceId);
    this.lastPersistedSecondBySessionKey.delete(sessionKey);

    const progressMap = await this.readSavedProgressMap();
    if (!(sessionKey in progressMap)) return;

    delete progressMap[sessionKey];
    await this.writeSavedProgressMap(progressMap);
  }

  private saveCurrentSessionProgress(positionSeconds: number) {
    const current = this.getState();
    if (!current.reflectionId || !current.voiceId) return;

    void this.saveProgressPosition(
      current.reflectionId,
      current.voiceId,
      positionSeconds,
    );
  }

  private async ensureAudioCacheDirectory() {
    if (!AUDIO_CACHE_DIR) return;
    const info = await FileSystem.getInfoAsync(AUDIO_CACHE_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(AUDIO_CACHE_DIR, {
        intermediates: true,
      });
    }
  }

  async getLocalAudioUriIfExists(
    reflectionId: string,
    voiceId: string,
    type: "story" | "bridge" | "merged",
  ): Promise<string | null> {
    const localPath = this.getLocalAudioPath(reflectionId, voiceId, type);
    const info = await FileSystem.getInfoAsync(localPath);
    return info.exists ? localPath : null;
  }

  async prefetchAudio(
    sourceUrl: string,
    reflectionId: string,
    voiceId: string,
    type: "story" | "bridge" | "merged",
  ): Promise<string> {
    const trimmedUrl = sourceUrl?.trim();
    if (!trimmedUrl) return "";

    const existing = await this.getLocalAudioUriIfExists(
      reflectionId,
      voiceId,
      type,
    );
    if (existing) return existing;

    const key = `${reflectionId}_${voiceId}_${type}`;
    const inFlight = this.prefetchPromises.get(key);
    if (inFlight) return inFlight;

    const promise = (async () => {
      try {
        return await this.resolvePlayableAudioUri(
          trimmedUrl,
          reflectionId,
          voiceId,
          type,
        );
      } finally {
        this.prefetchPromises.delete(key);
      }
    })();

    this.prefetchPromises.set(key, promise);
    return promise;
  }

  private async resolvePlayableAudioUri(
    sourceUrl: string,
    reflectionId: string,
    voiceId: string,
    type: "story" | "bridge" | "merged",
  ): Promise<string> {
    const localUri = await this.getLocalAudioUriIfExists(
      reflectionId,
      voiceId,
      type,
    );
    if (localUri) return localUri;

    const trimmedUrl = sourceUrl?.trim();
    if (!trimmedUrl) return "";

    if (trimmedUrl.startsWith("file://")) {
      return trimmedUrl;
    }

    try {
      await this.ensureAudioCacheDirectory();
      const localPath = this.getLocalAudioPath(reflectionId, voiceId, type);
      const downloadResult = await FileSystem.downloadAsync(
        trimmedUrl,
        localPath,
      );
      return downloadResult.uri;
    } catch (error) {
      return trimmedUrl;
    }
  }

  private async getMergedPlayableUri(
    reflectionId: string,
    voiceId: string,
  ): Promise<string | null> {
    const localMerged = await this.getLocalAudioUriIfExists(
      reflectionId,
      voiceId,
      "merged",
    );
    if (localMerged) {
      return localMerged;
    }

    try {
      const mergedUrl = await reflectionService.getReflectionAudioUrl(
        reflectionId,
        voiceId,
      );
      if (!mergedUrl) {
        return null;
      }

      const playableMerged = await this.resolvePlayableAudioUri(
        mergedUrl,
        reflectionId,
        voiceId,
        "merged",
      );
      return playableMerged || null;
    } catch (error) {
      return null;
    }
  }

  private warmMergedAudioInBackground(reflectionId: string, voiceId: string) {
    const key = this.getReflectionVoiceKey(reflectionId, voiceId);
    if (this.mergedWarmupPromises.has(key)) {
      return;
    }

    const promise = (async () => {
      try {
        let mergedUrl = await reflectionService.getReflectionAudioUrl(
          reflectionId,
          voiceId,
        );

        if (!mergedUrl) {
          await reflectionService.generateReflectionAudio(
            reflectionId,
            voiceId,
          );
          mergedUrl = await reflectionService.getReflectionAudioUrl(
            reflectionId,
            voiceId,
          );
        }

        if (mergedUrl) {
          await this.resolvePlayableAudioUri(
            mergedUrl,
            reflectionId,
            voiceId,
            "merged",
          );
        }
      } catch (error) {
        // Handle error silently
      } finally {
        this.mergedWarmupPromises.delete(key);
      }
    })();

    this.mergedWarmupPromises.set(key, promise);
  }

  private async ensurePlayerReady() {
    if (!this.isPlayerInitialized) {
      await TrackPlayer.setupPlayer();
      await TrackPlayer.updateOptions({
        capabilities: [],
        compactCapabilities: [],
        notificationCapabilities: [],
        progressUpdateEventInterval: 0.25,
        android: {
          alwaysPauseOnInterruption: true,
          appKilledPlaybackBehavior:
            AppKilledPlaybackBehavior.StopPlaybackAndRemoveNotification,
        },
      });
      await TrackPlayer.setRepeatMode(RepeatMode.Off);
      this.isPlayerInitialized = true;
    }

    if (this.subscriptions.length === 0) {
      this.attachListeners();
    }

    // Surface readiness to the UI so the Play button can un-disable once the
    // native engine is actually set up.
    if (!this.getState().isPlayerReady) {
      this.setState({ isPlayerReady: true });
    }
  }

  /**
   * Pre-warm the native audio engine without starting a session. Called from
   * the player component on mount so TrackPlayer.setupPlayer() is usually done
   * before the user's first tap. Errors are swallowed — the real startSession
   * path still calls ensurePlayerReady and will surface failures there.
   */
  async prewarm(): Promise<void> {
    try {
      await this.ensurePlayerReady();
    } catch (error) {
      // Non-fatal: startSession will retry ensurePlayerReady and report.
    }
  }

  private attachListeners() {
    this.clearListeners();

    this.subscriptions.push(
      TrackPlayer.addEventListener(Event.PlaybackState, (event) => {
        const playbackEvent = event as PlaybackState;
        const current = this.getState();
        const phase = mapPlaybackStateToPhase(
          playbackEvent.state,
          current.isWaitingForBridge,
        );

        // Prevent transient "ended" during story→bridge auto-advance.
        // The real "ended" comes from handleQueueEnded when bridge finishes.
        if (
          phase === "ended" &&
          current.hasBridgeTrack &&
          current.activeTrack !== "bridge"
        ) {
          this.setState({ playbackState: playbackEvent.state });
          return;
        }

        this.setState({
          playbackState: playbackEvent.state,
          phase,
        });
      }),
    );

    this.subscriptions.push(
      TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (event) => {
        const current = this.getState();

        if (current.isMergedPlayback) {
          this.setState({
            position: event.position,
            buffered: event.buffered,
          });
          this.saveCurrentSessionProgress(event.position);
          return;
        }

        // Determine which track is playing from the event.
        // `event.track` can be an index (0/1) or a track id string depending on platform/version.
        const rawTrack = event.track;
        let eventTrack: "story" | "bridge";

        if (
          rawTrack === 1 ||
          (typeof rawTrack === "string" && rawTrack === BRIDGE_TRACK_ID)
        ) {
          eventTrack = "bridge";
        } else if (
          rawTrack === 0 ||
          (typeof rawTrack === "string" && rawTrack === STORY_TRACK_ID)
        ) {
          eventTrack = "story";
        } else {
          eventTrack = current.activeTrack === "bridge" ? "bridge" : "story";
        }

        const switchedToBridge =
          eventTrack === "bridge" && current.activeTrack !== "bridge";

        if (switchedToBridge) {
          this.bridgePositionBaseSeconds = Math.max(
            current.storyDuration,
            current.position,
          );
          this.setState({
            activeTrack: "bridge",
            position: this.bridgePositionBaseSeconds,
          });
        }

        // If event says bridge but state says story, update state immediately
        if (
          eventTrack === "bridge" &&
          current.activeTrack === "story" &&
          current.hasBridgeTrack
        ) {
          this.setState({ activeTrack: "bridge" });
        }

        if (eventTrack === "story") {
          this.bridgePositionBaseSeconds = 0;
        }

        const bridgeBase =
          eventTrack === "bridge"
            ? current.storyDuration > 0
              ? current.storyDuration
              : this.bridgePositionBaseSeconds
            : 0;

        // Calculate position based on which track the event is from
        const position =
          eventTrack === "bridge"
            ? bridgeBase + event.position
            : event.position;

        const buffered =
          eventTrack === "bridge"
            ? bridgeBase + event.buffered
            : event.buffered;

        // Only prevent huge backwards jumps (more than 5 seconds)
        if (!switchedToBridge && position < current.position - 5) {
          return;
        }

        this.setState({
          position,
          buffered,
        });
        this.saveCurrentSessionProgress(position);
      }),
    );

    this.subscriptions.push(
      TrackPlayer.addEventListener(
        Event.PlaybackActiveTrackChanged,
        async (event) => {
          await this.handleActiveTrackChanged(
            event as PlaybackActiveTrackChangedEvent,
          );
        },
      ),
    );

    this.subscriptions.push(
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, async (event) => {
        await this.handleQueueEnded(event as PlaybackQueueEndedEvent);
      }),
    );

    this.subscriptions.push(
      TrackPlayer.addEventListener(Event.PlaybackError, (event) => {
        this.setState({
          phase: "error",
          playbackState: State.Error,
          error: event.message || "Audio playback failed",
        });
      }),
    );
  }

  private async syncPlayerState() {
    try {
      const currentState = await TrackPlayer.getPlaybackState();

      const current = this.getState();
      const phase = mapPlaybackStateToPhase(
        currentState.state,
        current.isWaitingForBridge,
      );

      this.setState({
        playbackState: currentState.state,
        phase,
      });
    } catch (error) {
      // Handle error silently
    }
  }

  private async fetchTrackDurations() {
    try {
      const queue = await TrackPlayer.getQueue();
      // Silently fetch durations
    } catch (error) {
      // Handle error silently
    }
  }

  private startDurationPolling(sessionToken: number) {
    const pollInterval = setInterval(async () => {
      // Stop polling if this session ended
      if (sessionToken !== this.sessionToken) {
        clearInterval(pollInterval);
        return;
      }

      try {
        const activeTrack = await TrackPlayer.getActiveTrack();
        if (!activeTrack || !activeTrack.duration) return;

        const current = this.getState();
        const trackDuration = activeTrack.duration;

        if (current.isMergedPlayback) {
          if (current.totalDuration !== trackDuration) {
            this.setState({
              storyDuration: trackDuration,
              totalDuration: trackDuration,
            });
            // Stop polling once we have duration
            clearInterval(pollInterval);
          }
        } else if (
          !current.isMergedPlayback &&
          current.activeTrack === "story"
        ) {
          if (current.storyDuration !== trackDuration && trackDuration > 0) {
            this.setState({
              storyDuration: trackDuration,
              totalDuration: current.hasBridgeTrack
                ? trackDuration + current.bridgeDuration
                : trackDuration,
            });
          }
        }
      } catch (error) {
        // Silently ignore polling errors
      }
    }, 100);

    // Stop polling after 10 seconds
    setTimeout(() => clearInterval(pollInterval), 10000);
  }

  private startPositionPolling(sessionToken: number) {
    // Poll for position as a fallback if events aren't coming through
    const positionPoll = setInterval(async () => {
      if (sessionToken !== this.sessionToken) {
        clearInterval(positionPoll);
        return;
      }

      try {
        const [trackPosition, activeTrackIndex] = await Promise.all([
          TrackPlayer.getPosition(),
          TrackPlayer.getActiveTrackIndex(),
        ]);
        const current = this.getState();

        // Detect if player is actually on bridge track
        const isActuallyBridge =
          activeTrackIndex === 1 && !current.isMergedPlayback;

        // Auto-fix activeTrack state if player moved to bridge but state is stale
        const justSwitchedToBridge =
          isActuallyBridge && current.activeTrack !== "bridge";
        if (justSwitchedToBridge) {
          this.bridgePositionBaseSeconds = Math.max(
            current.storyDuration,
            current.position,
          );
          this.setState({
            activeTrack: "bridge",
            phase: "playing",
            isWaitingForBridge: false,
          });
        }

        const bridgeBase =
          current.storyDuration > 0
            ? current.storyDuration
            : this.bridgePositionBaseSeconds;

        // Use actual track index to determine position calculation
        const isBridge =
          isActuallyBridge ||
          (current.activeTrack === "bridge" && !current.isMergedPlayback);

        const adjustedPosition = isBridge
          ? bridgeBase + trackPosition
          : trackPosition;

        // Prevent huge backwards jumps, but not during track switch
        if (!justSwitchedToBridge && adjustedPosition < current.position - 5) {
          return;
        }

        // Update whenever position changed enough while session is active.
        // During story->bridge handoff, phase can be transiently paused/ended.
        if (Math.abs(adjustedPosition - current.position) > 0.1) {
          this.setState({ position: adjustedPosition });
          this.saveCurrentSessionProgress(adjustedPosition);
        }
      } catch (error) {
        // Silently ignore polling errors
      }
    }, 250); // Poll every 250ms

    // Stop polling only when session changes (stopAndReset changes sessionToken)
    const checkInterval = setInterval(() => {
      if (sessionToken !== this.sessionToken) {
        clearInterval(positionPoll);
        clearInterval(checkInterval);
      }
    }, 1000);
  }

  private async handleActiveTrackChanged(
    event: PlaybackActiveTrackChangedEvent,
  ) {
    const state = this.getState();

    if (event.index === 0) {
      this.bridgePositionBaseSeconds = 0;
      this.setState({ activeTrack: "story" });
      return;
    }

    if (event.index === 1) {
      this.bridgePositionBaseSeconds = Math.max(
        state.storyDuration,
        state.position,
      );
      this.setState({
        activeTrack: "bridge",
        isWaitingForBridge: false,
        pendingBridgeSeekSeconds: null,
        phase: "playing",
        position: this.bridgePositionBaseSeconds,
      });
      return;
    }

    if (
      event.lastIndex === 0 &&
      event.index === undefined &&
      state.isBridgeGenerating &&
      !state.hasBridgeTrack
    ) {
      await TrackPlayer.pause().catch(() => undefined);
      this.setState({
        activeTrack: "story",
        isWaitingForBridge: true,
        phase: "generating_bridge",
      });
    }
  }

  private async handleQueueEnded(event: PlaybackQueueEndedEvent) {
    const state = this.getState();
    const rawTrack = (event as PlaybackQueueEndedEvent & { track?: unknown })
      .track;
    const endedStoryTrack =
      rawTrack === 0 ||
      (typeof rawTrack === "string" && rawTrack === STORY_TRACK_ID);
    const endedBridgeTrack =
      rawTrack === 1 ||
      (typeof rawTrack === "string" && rawTrack === BRIDGE_TRACK_ID);

    if (endedStoryTrack) {
      if (!state.hasBridgeTrack && state.isBridgeGenerating) {
        await TrackPlayer.pause().catch(() => undefined);
        this.setState({
          activeTrack: "story",
          isWaitingForBridge: true,
          phase: "generating_bridge",
        });
        return;
      }

      if (state.hasBridgeTrack) {
        this.bridgePositionBaseSeconds = Math.max(
          state.storyDuration,
          state.position,
        );
        this.setState({
          activeTrack: "bridge",
          phase: "playing",
          isWaitingForBridge: false,
          position: this.bridgePositionBaseSeconds,
        });
        return;
      }

      if (!state.hasBridgeTrack && state.bridgeGenerationFailed) {
        this.setState({ phase: "ended" });
        if (state.reflectionId && state.voiceId) {
          void this.clearSavedProgressPosition(
            state.reflectionId,
            state.voiceId,
          );
        }
      }
      return;
    }

    if (endedBridgeTrack) {
      this.setState({
        activeTrack: "bridge",
        phase: "ended",
      });
      if (state.reflectionId && state.voiceId) {
        void this.clearSavedProgressPosition(state.reflectionId, state.voiceId);
      }
    }
  }

  private async appendBridgeToQueue(
    bridgeAudioUrl: string,
    token: number,
    reflectionId: string,
    voiceId: string,
  ): Promise<void> {
    if (!bridgeAudioUrl || token !== this.sessionToken) return;

    const state = this.getState();
    if (state.hasBridgeTrack) {
      this.setState({
        isBridgeGenerating: false,
        bridgeGenerationFailed: false,
      });
      return;
    }

    const playableBridgeUri = await this.resolvePlayableAudioUri(
      bridgeAudioUrl,
      reflectionId,
      voiceId,
      "bridge",
    );

    // Fetch bridge duration before adding to queue
    const bridgeDuration = await this.fetchAudioDuration(playableBridgeUri);

    const bridgeTrack: Track = {
      id: BRIDGE_TRACK_ID,
      url: playableBridgeUri,
      title: "Reflection",
      artist: state.artist,
    };

    await TrackPlayer.add(bridgeTrack);

    if (token !== this.sessionToken) return;

    const nextState = this.getState();
    this.setState({
      hasBridgeTrack: true,
      isBridgeGenerating: false,
      bridgeGenerationFailed: false,
      bridgeDuration,
      totalDuration: nextState.storyDuration + bridgeDuration,
    });

    if (nextState.isWaitingForBridge) {
      const pendingBridgeSeekSeconds = nextState.pendingBridgeSeekSeconds ?? 0;

      await TrackPlayer.skip(1, Math.max(pendingBridgeSeekSeconds, 0)).catch(
        () => undefined,
      );
      await TrackPlayer.play().catch(() => undefined);

      this.setState({
        activeTrack: "bridge",
        isWaitingForBridge: false,
        pendingBridgeSeekSeconds: null,
        phase: "playing",
      });
    }

    this.warmMergedAudioInBackground(reflectionId, voiceId);
  }

  private async generateBridgeInBackground(
    params: StartReflectionPlaybackParams,
    token: number,
  ) {
    if (this.bridgeGenerationPromise) return this.bridgeGenerationPromise;

    const cachedBridgeUri = await this.getLocalAudioUriIfExists(
      params.reflectionId,
      params.voiceId,
      "bridge",
    );
    if (cachedBridgeUri) {
      await this.appendBridgeToQueue(
        cachedBridgeUri,
        token,
        params.reflectionId,
        params.voiceId,
      );
      return;
    }

    this.setState({
      isBridgeGenerating: true,
      bridgeGenerationFailed: false,
      error: null,
    });

    this.bridgeGenerationPromise = (async () => {
      try {
        const response = await reflectionService.generateReflectionAudio(
          params.reflectionId,
          params.voiceId,
        );

        if (token !== this.sessionToken) return;

        const bridgeAudioUrl = response.bridge_audio_url || "";

        if (response.story_audio_url) {
          await this.resolvePlayableAudioUri(
            response.story_audio_url,
            params.reflectionId,
            params.voiceId,
            "story",
          );
        }

        if (!bridgeAudioUrl) {
          this.setState({
            isBridgeGenerating: false,
            bridgeGenerationFailed: true,
            isWaitingForBridge: false,
            pendingBridgeSeekSeconds: null,
          });
          return;
        }

        await this.appendBridgeToQueue(
          bridgeAudioUrl,
          token,
          params.reflectionId,
          params.voiceId,
        );
      } catch (error) {
        if (token !== this.sessionToken) return;

        const current = this.getState();
        this.setState({
          isBridgeGenerating: false,
          bridgeGenerationFailed: true,
          isWaitingForBridge: false,
          pendingBridgeSeekSeconds: null,
          phase: current.playbackState === State.Playing ? "playing" : "paused",
          error: toErrorMessage(error, "Bridge generation failed"),
        });
      } finally {
        if (token === this.sessionToken) {
          this.bridgeGenerationPromise = null;
        }
      }
    })();

    return this.bridgeGenerationPromise;
  }

  async startSession(params: StartReflectionPlaybackParams): Promise<void> {
    try {
      const token = Date.now();
      this.sessionToken = token;
      this.bridgeGenerationPromise = null;
      this.bridgePositionBaseSeconds = 0;

      await this.ensurePlayerReady();

      this.setState({
        ...INITIAL_STATE,
        // ensurePlayerReady() above guarantees the engine is set up; keep the
        // readiness flag true through the INITIAL_STATE reset so the Play
        // button doesn't flicker back to disabled at session start.
        isPlayerReady: true,
        reflectionId: params.reflectionId,
        voiceId: params.voiceId,
        title: params.title || "Reflection Audio",
        artist: params.artist || BRAND.name,
        phase: "starting",
        playbackState: State.Loading,
      });

      await TrackPlayer.reset();

      const storyAudioUrl = params.storyAudioUrl?.trim();
      if (!storyAudioUrl) {
        throw new Error("Story audio URL is required to start playback");
      }

      const playableStoryUri = await this.resolvePlayableAudioUri(
        storyAudioUrl,
        params.reflectionId,
        params.voiceId,
        "story",
      );

      // Fetch story duration before adding to queue
      const storyDuration = await this.fetchAudioDuration(playableStoryUri);

      const storyTrack: Track = {
        id: STORY_TRACK_ID,
        url: playableStoryUri,
        title: "Story",
        artist: params.artist || BRAND.name,
      };

      await TrackPlayer.setQueue([storyTrack]);
      await TrackPlayer.setRate(1).catch(() => undefined);
      await TrackPlayer.play();

      // Start position polling as fallback for progress events
      this.startPositionPolling(token);

      this.setState({
        activeTrack: "story",
        phase: "playing",
        playbackState: State.Playing,
        storyDuration,
        totalDuration: storyDuration,
      });

      const savedPosition = await this.getSavedProgressPosition(
        params.reflectionId,
        params.voiceId,
      );

      const existingBridgeUrl = params.bridgeAudioUrl?.trim();
      if (existingBridgeUrl) {
        await this.appendBridgeToQueue(
          existingBridgeUrl,
          token,
          params.reflectionId,
          params.voiceId,
        );
      } else {
        void this.generateBridgeInBackground(params, token);
      }

      if (savedPosition && savedPosition > 1) {
        await this.seekTo(savedPosition).catch(() => undefined);
      }
    } catch (error) {
      this.setState({
        error: `Failed to start playback: ${error instanceof Error ? error.message : "Unknown error"}`,
        phase: "error",
      });
      throw error;
    }
  }

  async play(): Promise<void> {
    try {
      await this.ensurePlayerReady();
      await TrackPlayer.play();
      // Sync state after play to ensure UI reflects actual state
      await this.syncPlayerState();
    } catch (error) {
      throw error;
    }
  }

  async pause(): Promise<void> {
    try {
      await this.ensurePlayerReady();
      await TrackPlayer.pause();
      // Sync state after pause to ensure UI reflects actual state
      await this.syncPlayerState();
    } catch (error) {
      throw error;
    }
  }

  async togglePlayPause(): Promise<void> {
    try {
      const state = this.getState();

      if (state.playbackState === State.Playing) {
        await this.pause();
        return;
      }

      await this.play();
    } catch (error) {
      this.setState({
        error: `Playback error: ${error instanceof Error ? error.message : "Unknown error"}`,
        phase: "error",
      });
    }
  }

  async setPlaybackRate(rate: number): Promise<void> {
    const normalizedRate = Number.isFinite(rate)
      ? Math.min(2, Math.max(1, rate))
      : 1;

    try {
      await this.ensurePlayerReady();
      await TrackPlayer.setRate(normalizedRate).catch(() => undefined);
      this.setState({ playbackRate: normalizedRate });
    } catch (error) {
      throw error;
    }
  }

  async seekTo(sessionPositionSeconds: number): Promise<void> {
    await this.ensurePlayerReady();

    const state = this.getState();
    const target = Math.max(0, sessionPositionSeconds);

    if (state.isMergedPlayback) {
      await TrackPlayer.skip(0).catch(() => undefined);
      await TrackPlayer.seekTo(target).catch(() => undefined);
      this.setState({
        activeTrack: "story",
        position: target,
        pendingBridgeSeekSeconds: null,
      });
      this.saveCurrentSessionProgress(target);
      return;
    }

    const storyDuration = Math.max(0, state.storyDuration);

    if (storyDuration > 0 && target > storyDuration) {
      const bridgeOffset = target - storyDuration;

      if (state.hasBridgeTrack) {
        await TrackPlayer.skip(1).catch(() => undefined);
        await TrackPlayer.seekTo(bridgeOffset).catch(() => undefined);
        this.setState({
          activeTrack: "bridge",
          position: target,
          isWaitingForBridge: false,
          pendingBridgeSeekSeconds: null,
          phase: "paused",
        });
        this.saveCurrentSessionProgress(target);
        return;
      }

      await TrackPlayer.skip(0).catch(() => undefined);
      await TrackPlayer.seekTo(Math.max(storyDuration - 0.05, 0)).catch(
        () => undefined,
      );
      await TrackPlayer.pause().catch(() => undefined);

      this.setState({
        activeTrack: "story",
        position: storyDuration,
        isWaitingForBridge: true,
        pendingBridgeSeekSeconds: bridgeOffset,
        phase: "generating_bridge",
      });
      this.saveCurrentSessionProgress(storyDuration);
      return;
    }

    await TrackPlayer.skip(0).catch(() => undefined);
    await TrackPlayer.seekTo(target).catch(() => undefined);

    this.setState({
      activeTrack: "story",
      position: target,
      isWaitingForBridge: false,
      pendingBridgeSeekSeconds: null,
      phase: "paused",
    });
    this.saveCurrentSessionProgress(target);
  }

  private async fetchAudioDuration(url: string): Promise<number> {
    if (!url) return 0;

    try {
      const sound = new Audio.Sound();
      await sound.loadAsync({ uri: url });
      const status = await sound.getStatusAsync();
      await sound.unloadAsync();

      // status might be an error, check for isLoaded
      if (!status.isLoaded) {
        return 0;
      }

      const durationSeconds = ((status as any).durationMillis || 0) / 1000;
      return durationSeconds;
    } catch (error) {
      return 0;
    }
  }

  async stopAndReset(): Promise<void> {
    // Save current position before stopping to preserve state for resume
    const currentState = this.getState();
    if (currentState.reflectionId && currentState.voiceId && currentState.position > 0) {
      this.saveCurrentSessionProgress(currentState.position);
    }

    this.sessionToken += 1;
    this.bridgeGenerationPromise = null;
    this.bridgePositionBaseSeconds = 0;

    await TrackPlayer.stop().catch(() => undefined);
    await TrackPlayer.reset().catch(() => undefined);

    this.clearListeners();
    this.setState({ ...INITIAL_STATE });
  }

  async hideNotification(): Promise<void> {
    try {
      await TrackPlayer.hideNotification?.();
    } catch (error) {
      // Ignore missing method on platforms where it's unavailable
    }
  }

  getPlaylist(): ReflectionPlaylistItem[] {
    const state = this.getState();

    return [
      {
        id: "story",
        title: "Story",
        status: "ready",
        isActive: state.activeTrack === "story",
      },
      {
        id: "bridge",
        title: "Reflection",
        status: state.isMergedPlayback
          ? "ready"
          : state.hasBridgeTrack
            ? "ready"
            : state.bridgeGenerationFailed
              ? "failed"
              : "pending",
        isActive: state.activeTrack === "bridge",
      },
    ];
  }
}

export const ReflectionPlayerService = new ReflectionPlayerServiceClass();

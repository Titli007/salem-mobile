const listeners: Record<string, (event: any) => void> = {};

jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///tmp/",
  cacheDirectory: "file:///tmp/",
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  makeDirectoryAsync: jest.fn(async () => undefined),
  downloadAsync: jest.fn(async (url: string, localPath: string) => ({
    uri: localPath,
  })),
}));

jest.mock("expo-av", () => ({
  Audio: {
    Sound: class {
      async loadAsync() {
        return undefined;
      }
      async getStatusAsync() {
        return { isLoaded: true, durationMillis: 10000 };
      }
      async unloadAsync() {
        return undefined;
      }
    },
  },
}));

jest.mock("@/services/reflectionService", () => ({
  reflectionService: {
    getReflectionAudioUrl: jest.fn(async () => null),
    generateReflectionAudio: jest.fn(async () => ({
      story_audio_url: "",
      bridge_audio_url: "",
    })),
  },
}));

jest.mock("react-native-track-player", () => {
  const State = {
    None: 0,
    Ready: 1,
    Playing: 2,
    Paused: 3,
    Stopped: 4,
    Buffering: 5,
    Loading: 6,
    Error: 7,
    Ended: 8,
  };

  const Event = {
    PlaybackState: "playback-state",
    PlaybackProgressUpdated: "playback-progress-updated",
    PlaybackActiveTrackChanged: "playback-active-track-changed",
    PlaybackQueueEnded: "playback-queue-ended",
    PlaybackError: "playback-error",
  };

  return {
    __esModule: true,
    default: {
      setupPlayer: jest.fn(async () => undefined),
      updateOptions: jest.fn(async () => undefined),
      setRepeatMode: jest.fn(async () => undefined),
      addEventListener: jest.fn((event: string, callback: (payload: any) => void) => {
        listeners[event] = callback;
        return { remove: jest.fn() };
      }),
      reset: jest.fn(async () => undefined),
      setQueue: jest.fn(async () => undefined),
      add: jest.fn(async () => undefined),
      play: jest.fn(async () => undefined),
      pause: jest.fn(async () => undefined),
      stop: jest.fn(async () => undefined),
      skip: jest.fn(async () => undefined),
      seekTo: jest.fn(async () => undefined),
      getPlaybackState: jest.fn(async () => ({ state: State.None })),
      getQueue: jest.fn(async () => []),
      getActiveTrack: jest.fn(async () => ({ duration: 10 })),
      getPosition: jest.fn(async () => 0),
    },
    AppKilledPlaybackBehavior: {
      StopPlaybackAndRemoveNotification: "stop-playback-remove-notification",
    },
    Capability: {},
    Event,
    RepeatMode: { Off: 0 },
    State,
  };
});

import { Event } from "react-native-track-player";
import {
  ReflectionPlayerService,
  useReflectionPlayerStore,
} from "@/services/reflectionPlayerService";

describe("ReflectionPlayerService progress mapping", () => {
  beforeEach(async () => {
    Object.keys(listeners).forEach((key) => delete listeners[key]);
    jest.clearAllMocks();
    (ReflectionPlayerService as any).startPositionPolling = jest.fn();
    (ReflectionPlayerService as any).warmMergedAudioInBackground = jest.fn();
    await ReflectionPlayerService.stopAndReset();
  });

  it("advances overall position when bridge progress event uses bridge track id", async () => {
    await ReflectionPlayerService.startSession({
      reflectionId: "r1",
      voiceId: "v1",
      storyAudioUrl: "https://example.com/story.mp3",
      bridgeAudioUrl: "https://example.com/bridge.mp3",
      title: "Story",
      artist: "Voice",
    });

    useReflectionPlayerStore.setState({
      activeTrack: "story",
      hasBridgeTrack: true,
      storyDuration: 10,
      position: 10,
    });

    const progressListener = listeners[Event.PlaybackProgressUpdated];
    expect(progressListener).toBeDefined();

    progressListener({
      track: "reflection-bridge",
      position: 1.5,
      buffered: 2,
    });

    const state = useReflectionPlayerStore.getState();
    expect(state.activeTrack).toBe("bridge");
    expect(state.position).toBeCloseTo(11.5, 3);
  });

  it("advances overall position when bridge progress event uses track index 1", async () => {
    await ReflectionPlayerService.startSession({
      reflectionId: "r1",
      voiceId: "v1",
      storyAudioUrl: "https://example.com/story.mp3",
      bridgeAudioUrl: "https://example.com/bridge.mp3",
      title: "Story",
      artist: "Voice",
    });

    useReflectionPlayerStore.setState({
      activeTrack: "story",
      hasBridgeTrack: true,
      storyDuration: 10,
      position: 10,
    });

    const progressListener = listeners[Event.PlaybackProgressUpdated];
    expect(progressListener).toBeDefined();

    progressListener({
      track: 1,
      position: 2,
      buffered: 2.2,
    });

    const state = useReflectionPlayerStore.getState();
    expect(state.activeTrack).toBe("bridge");
    expect(state.position).toBeCloseTo(12, 3);
    expect(state.buffered).toBeCloseTo(12.2, 3);
  });
});

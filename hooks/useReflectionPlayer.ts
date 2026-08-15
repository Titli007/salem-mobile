import { useMemo } from "react";
import {
  ReflectionPlayerService,
  useReflectionPlayerStore,
} from "@/services/reflectionPlayerService";

export function useReflectionPlayer() {
  const state = useReflectionPlayerStore();

  const playlist = useMemo(
    () => ReflectionPlayerService.getPlaylist(),
    [
      state.activeTrack,
      state.hasBridgeTrack,
      state.bridgeGenerationFailed,
      state.isBridgeGenerating,
    ],
  );

  return {
    ...state,
    playlist,
    startSession: ReflectionPlayerService.startSession.bind(
      ReflectionPlayerService,
    ),
    play: ReflectionPlayerService.play.bind(ReflectionPlayerService),
    pause: ReflectionPlayerService.pause.bind(ReflectionPlayerService),
    togglePlayPause: ReflectionPlayerService.togglePlayPause.bind(
      ReflectionPlayerService,
    ),
    setPlaybackRate: ReflectionPlayerService.setPlaybackRate.bind(
      ReflectionPlayerService,
    ),
    seekTo: ReflectionPlayerService.seekTo.bind(ReflectionPlayerService),
    stopAndReset: ReflectionPlayerService.stopAndReset.bind(
      ReflectionPlayerService,
    ),
    prewarm: ReflectionPlayerService.prewarm.bind(ReflectionPlayerService),
  };
}

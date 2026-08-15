import TrackPlayer, { Event } from "react-native-track-player";
import { ReflectionPlayerService } from "@/services/reflectionPlayerService";

export async function reflectionPlayerPlaybackService() {
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    void ReflectionPlayerService.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    void ReflectionPlayerService.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    void ReflectionPlayerService.stopAndReset();
  });

  TrackPlayer.addEventListener(Event.RemoteSeek, (event) => {
    void ReflectionPlayerService.seekTo(event.position);
  });
}

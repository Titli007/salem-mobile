import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  View,
  ActivityIndicator,
  AppState,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { State } from "react-native-track-player";
import { RotateCcw } from "lucide-react-native";
import { GlowingAnimation } from "@/components/ui";
import { ResponsiveText } from "@/components/shared";
import { type StartReflectionPlaybackParams } from "@/services/reflectionPlayerService";
import { useReflectionPlayer } from "@/hooks/useReflectionPlayer";
import { Slider } from "@miblanchard/react-native-slider";

interface ReflectionAudioPlayerProps extends StartReflectionPlaybackParams {
  autoStart?: boolean;
  onSessionEnd?: () => void;
  subtitle?: string;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

const formatDuration = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const safeSeconds = Math.floor(seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
};

export function ReflectionAudioPlayer({
  autoStart = true,
  onSessionEnd,
  subtitle,
  ...sessionParams
}: ReflectionAudioPlayerProps) {
  const {
    phase,
    position,
    totalDuration,
    error,
    playbackState,
    playbackRate,
    isPlayerReady,
    startSession,
    play,
    pause,
    togglePlayPause,
    setPlaybackRate,
    stopAndReset,
    seekTo,
    prewarm,
  } = useReflectionPlayer();

  const [isPressed, setIsPressed] = useState(false);
  const didFireSessionEndRef = useRef(false);

  // Pre-warm the native audio engine on mount so TrackPlayer.setupPlayer()
  // is usually done before the first tap — otherwise it can still be running
  // while the controls are already on screen and the Play button is tapped.
  useEffect(() => {
    void prewarm();
  }, [prewarm]);

  useEffect(() => {
    if (!autoStart) return;

    void startSession(sessionParams);

    return () => {
      void stopAndReset();
    };
  }, [
    autoStart,
    sessionParams.reflectionId,
    sessionParams.storyAudioUrl,
    sessionParams.bridgeAudioUrl,
    sessionParams.voiceId,
  ]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (
        (nextAppState === "background" || nextAppState === "inactive") &&
        playbackState === State.Playing
      ) {
        void pause();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [playbackState, pause]);

  useEffect(() => {
    console.log("Position: ", position);
  }, [position]);

  const isPlaying = playbackState === State.Playing;
  const isLoading = phase === "generating_bridge" || phase === "starting";
  // The play/pause control is also "busy" while the native engine is still
  // being set up (TrackPlayer.setupPlayer). Disable + spin it until ready so a
  // tap before the engine exists can't no-op. Reuses the existing isLoading
  // visual treatment.
  const isPlayPauseBusy = isLoading || !isPlayerReady;
  const hasCompletedSession =
    phase === "ended" ||
    (totalDuration > 0 && position >= Math.max(totalDuration - 0.2, 0));
  const speedLabel = `${playbackRate}x`;

  useEffect(() => {
    if (!hasCompletedSession) return;
    if (!onSessionEnd) return;
    if (didFireSessionEndRef.current) return;

    didFireSessionEndRef.current = true;

    const timeoutId = setTimeout(() => {
      try {
        onSessionEnd();
      } catch (err) {
        console.error("[ReflectionAudioPlayer] onSessionEnd error:", err);
      }
    }, 1700);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [hasCompletedSession, onSessionEnd]);

  return (
    <View
      className="flex-1 justify-between"
      style={{ paddingVertical: 40, paddingHorizontal: 24 }}
    >
      <View className="items-center" style={{ marginTop: 8 }}>
        <GlowingAnimation shape="orb" size={280} />
      </View>

      <View>
        {/* Title and subtitle */}
        <View style={{ gap: 6 }}>
          <ResponsiveText
            size="heading"
            className="text-light font-bricolage-semibold text-center"
            lineHeightRatio={1.0}
          >
            {sessionParams.title || "Story"}
          </ResponsiveText>
          <ResponsiveText
            size="body"
            className="text-light/70 font-bricolage text-center"
          >
            {subtitle || sessionParams.artist || "Practice"}
          </ResponsiveText>
        </View>

        {/* Duration and seekbar */}
        <View style={{ gap: 8 }}>
          <View className="flex-row justify-between items-center">
            <ResponsiveText
              size="body"
              className="text-light/60 font-bricolage"
            >
              {formatDuration(position)}
            </ResponsiveText>
            <ResponsiveText
              size="body"
              className="text-light/60 font-bricolage"
            >
              {formatDuration(totalDuration)}
            </ResponsiveText>
          </View>

          <Slider
            trackStyle={{ height: 4, borderRadius: 2 }}
            thumbStyle={{
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: "#87CEFA",
            }}
            minimumValue={0}
            maximumValue={Math.max(totalDuration, 1)}
            value={position}
            minimumTrackTintColor="#87CEFA"
            maximumTrackTintColor="rgba(255, 255, 255, 0.2)"
            thumbTintColor="#87CEFA"
            disabled
          />

          {hasCompletedSession ? (
            <View className="items-center" style={{ marginTop: 6 }}>
              <Pressable
                onPress={async () => {
                  try {
                    await seekTo(0);
                    await play();
                  } catch (err) {
                    console.error(
                      "[ReflectionAudioPlayer] Error replaying playback:",
                      err,
                    );
                  }
                }}
                disabled={isLoading}
                style={{
                  width: 70,
                  height: 70,
                  borderRadius: 35,
                  backgroundColor: isLoading
                    ? "rgba(135, 206, 250, 0.5)"
                    : "#87CEFA",
                  justifyContent: "center",
                  alignItems: "center",
                  transform: [{ scale: isPressed && !isLoading ? 0.95 : 1 }],
                }}
                onPressIn={() => setIsPressed(true)}
                onPressOut={() => setIsPressed(false)}
              >
                <RotateCcw size={30} color="#1a1a1a" />
              </Pressable>
            </View>
          ) : (
            <View className="flex-row items-center" style={{ marginTop: 6 }}>
              <View style={{ flex: 1, alignItems: "flex-start" }}>
                <Pressable
                  onPress={async () => {
                    try {
                      await seekTo(0);
                      await play();
                    } catch (err) {
                      console.error(
                        "[ReflectionAudioPlayer] Error restarting playback:",
                        err,
                      );
                    }
                  }}
                  disabled={isLoading}
                  style={{ padding: 4 }}
                >
                  <Ionicons
                    name="play-skip-back"
                    size={30}
                    color={isLoading ? "rgba(255, 255, 255, 0.35)" : "#87CEFA"}
                  />
                </Pressable>
              </View>

              <View style={{ flex: 1, alignItems: "center" }}>
                <Pressable
                  onPress={async () => {
                    try {
                      await togglePlayPause();
                    } catch (err) {
                      console.error(
                        "[ReflectionAudioPlayer] Error in togglePlayPause:",
                        err,
                      );
                    }
                  }}
                  onPressIn={() => setIsPressed(true)}
                  onPressOut={() => setIsPressed(false)}
                  disabled={isPlayPauseBusy}
                  style={{
                    width: 70,
                    height: 70,
                    borderRadius: 35,
                    backgroundColor: isPlayPauseBusy
                      ? "rgba(135, 206, 250, 0.5)"
                      : "#87CEFA",
                    justifyContent: "center",
                    alignItems: "center",
                    transform: [{ scale: isPressed && !isPlayPauseBusy ? 0.95 : 1 }],
                  }}
                >
                  {isPlayPauseBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : isPlaying ? (
                    <Ionicons name="pause" size={32} color="#1a1a1a" />
                  ) : (
                    <Ionicons name="play" size={32} color="#1a1a1a" />
                  )}
                </Pressable>
              </View>

              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Pressable
                  onPress={async () => {
                    try {
                      const currentIndex = SPEED_OPTIONS.findIndex(
                        (value) => Math.abs(value - playbackRate) < 0.01,
                      );
                      const nextRate =
                        SPEED_OPTIONS[
                          currentIndex >= 0
                            ? (currentIndex + 1) % SPEED_OPTIONS.length
                            : 0
                        ];
                      await setPlaybackRate(nextRate);
                    } catch (err) {
                      console.error(
                        "[ReflectionAudioPlayer] Error updating playback speed:",
                        err,
                      );
                    }
                  }}
                  disabled={isLoading}
                  style={{
                    minWidth: 52,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ResponsiveText
                    size="body"
                    className="font-bricolage-semibold"
                    style={{
                      color: isLoading
                        ? "rgba(255, 255, 255, 0.35)"
                        : "#87CEFA",
                    }}
                  >
                    {speedLabel}
                  </ResponsiveText>
                </Pressable>
              </View>
            </View>
          )}
        </View>

      {/* Status messages */}
      {phase === "generating_bridge" ? (
        <ResponsiveText
          size="caption"
          className="text-light/70 font-bricolage text-center"
        >
          Generating reflection...
        </ResponsiveText>
      ) : null}

      {error ? (
        <ResponsiveText
          size="caption"
          className="text-peach font-bricolage text-center"
        >
          {error}
        </ResponsiveText>
      ) : null}
      </View>
    </View>
  );
}

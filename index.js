import TrackPlayer from "react-native-track-player";
import { reflectionPlayerPlaybackService } from "./services/reflectionPlayerPlaybackService";

TrackPlayer.registerPlaybackService(() => reflectionPlayerPlaybackService);

import "expo-router/entry";

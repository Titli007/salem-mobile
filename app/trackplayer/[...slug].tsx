import { useEffect } from 'react';
import { View } from 'react-native';

// This route catches all trackplayer:// URLs and does nothing
export default function TrackPlayerCatchAll() {
  useEffect(() => {
    console.log('[TrackPlayerCatchAll] Intercepted TrackPlayer URL, doing nothing');
  }, []);

  // Return an empty view - this prevents any navigation
  return <View style={{ flex: 1 }} />;
}

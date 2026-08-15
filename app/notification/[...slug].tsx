import { useEffect } from 'react';
import { View } from 'react-native';
import { useSegments } from 'expo-router';

export default function NotificationCatchAll() {
  const segments = useSegments();
  
  useEffect(() => {
    console.log('[NotificationCatchAll] Intercepted neshama URL:', segments.join('/'));
    console.log('[NotificationCatchAll] Full path:', '/' + segments.join('/'));
  }, [segments]);

  // Return an empty view - this prevents any navigation or UI
  return <View style={{ flex: 1, backgroundColor: 'transparent' }} />;
}

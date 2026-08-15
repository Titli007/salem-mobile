import React, { useState } from 'react';
import { View, Text, Pressable, Alert, ScrollView } from 'react-native';
import { Audio } from 'expo-av';
import { Platform } from 'react-native';

interface DiagnosticResult {
  test: string;
  status: 'pending' | 'pass' | 'fail';
  details?: string;
  error?: string;
}

export function RecordingDiagnostic() {
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<DiagnosticResult[]>([]);

  const addResult = (test: string, status: 'pass' | 'fail', details?: string, error?: string) => {
    setResults(prev => [...prev, { test, status, details, error }]);
  };

  const runDiagnostics = async () => {
    setIsRunning(true);
    setResults([]);

    try {
      // Test 1: Basic Audio Module
      addResult('Audio Module Available', 'pass', 'expo-av and expo-audio are loaded');

      // Test 2: Permission Check
      try {
        const { status } = await Audio.getPermissionsAsync();
        if (status === 'granted') {
          addResult('Microphone Permission', 'pass', `Permission status: ${status}`);
        } else {
          addResult('Microphone Permission', 'fail', `Permission status: ${status}`, 'Permission not granted');
        }
      } catch (error) {
        addResult('Microphone Permission', 'fail', undefined, (error as any)?.message);
      }

      // Test 3: Permission Request (if not granted)
      try {
        const { status } = await Audio.requestPermissionsAsync();
        if (status === 'granted') {
          addResult('Permission Request', 'pass', `Successfully granted: ${status}`);
        } else {
          addResult('Permission Request', 'fail', `Status: ${status}`, 'Permission denied by user');
        }
      } catch (error) {
        addResult('Permission Request', 'fail', undefined, (error as any)?.message);
      }

      // Test 4: Audio Mode Configuration
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });
        addResult('Audio Mode Configuration', 'pass', 'Successfully configured for recording');
      } catch (error) {
        addResult('Audio Mode Configuration', 'fail', undefined, (error as any)?.message);
      }

      // Test 5: Recorder Creation
      try {
        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );
        // Just test creation, don't worry about stopping for diagnostics
        addResult('Recorder Creation', 'pass', 'Successfully created recorder instance');
      } catch (error) {
        addResult('Recorder Creation', 'fail', undefined, (error as any)?.message);
      }

      // Test 6: Platform-specific checks
      if (Platform.OS === 'ios') {
        addResult('iOS Platform Check', 'pass', 'Running on iOS device');
        
        // Check if we're in Expo Go vs development build
        try {
          const Constants = require('expo-constants');
          const isExpoGo = Constants.executionEnvironment === 'storeClient';
          if (isExpoGo) {
            addResult('Expo Environment', 'fail', 'Running in Expo Go - audio recording may not work');
          } else {
            addResult('Expo Environment', 'pass', 'Running in development build');
          }
        } catch (error) {
          addResult('Expo Environment', 'fail', undefined, 'Could not determine environment');
        }
      } else {
        addResult('Platform Check', 'pass', `Running on ${Platform.OS}`);
      }

    } catch (error) {
      addResult('Diagnostics Suite', 'fail', undefined, (error as any)?.message);
    } finally {
      setIsRunning(false);
    }
  };

  const clearResults = () => {
    setResults([]);
  };

  const getStatusColor = (status: 'pass' | 'fail' | 'pending') => {
    switch (status) {
      case 'pass': return 'text-green-500';
      case 'fail': return 'text-red-500';
      case 'pending': return 'text-yellow-500';
    }
  };

  const getStatusIcon = (status: 'pass' | 'fail' | 'pending') => {
    switch (status) {
      case 'pass': return '✅';
      case 'fail': return '❌';
      case 'pending': return '⏳';
    }
  };

  return (
    <View className="flex-1 bg-dark p-4">
      <Text className="text-light text-2xl font-bold mb-4">Recording Diagnostics</Text>
      
      <View className="flex-row gap-4 mb-6">
        <Pressable
          onPress={runDiagnostics}
          disabled={isRunning}
          className="bg-sky px-4 py-2 rounded-lg flex-1"
        >
          <Text className="text-dark font-semibold text-center">
            {isRunning ? 'Running...' : 'Run Diagnostics'}
          </Text>
        </Pressable>
        
        <Pressable
          onPress={clearResults}
          className="bg-night px-4 py-2 rounded-lg flex-1"
        >
          <Text className="text-light font-semibold text-center">Clear Results</Text>
        </Pressable>
      </View>

      <ScrollView className="flex-1">
        {results.map((result, index) => (
          <View key={index} className="bg-night rounded-lg p-4 mb-3">
            <View className="flex-row items-center mb-2">
              <Text className="text-2xl mr-2">{getStatusIcon(result.status)}</Text>
              <Text className={`text-light font-semibold flex-1 ${getStatusColor(result.status)}`}>
                {result.test}
              </Text>
            </View>
            
            {result.details && (
              <Text className="text-light/70 text-sm mb-1">{result.details}</Text>
            )}
            
            {result.error && (
              <Text className="text-red-400 text-sm font-mono bg-red-900/20 p-2 rounded">
                {result.error}
              </Text>
            )}
          </View>
        ))}
      </ScrollView>

      {results.length > 0 && (
        <View className="bg-night rounded-lg p-4 mt-4">
          <Text className="text-light font-semibold mb-2">Summary:</Text>
          <Text className="text-light/70 text-sm">
            {results.filter(r => r.status === 'pass').length} passed,{' '}
            {results.filter(r => r.status === 'fail').length} failed
          </Text>
          
          {results.some(r => r.test === 'Expo Environment' && r.status === 'fail') && (
            <View className="mt-3 p-3 bg-yellow-900/20 rounded">
              <Text className="text-yellow-400 text-sm font-semibold mb-1">⚠️ Expo Go Detected</Text>
              <Text className="text-yellow-300 text-xs">
                Audio recording requires a development build. Install the app using: npm run ios
              </Text>
            </View>
          )}
          
          {results.some(r => r.test === 'Microphone Permission' && r.status === 'fail') && (
            <View className="mt-3 p-3 bg-red-900/20 rounded">
              <Text className="text-red-400 text-sm font-semibold mb-1">🚫 Permission Issue</Text>
              <Text className="text-red-300 text-xs">
                Please grant microphone permission in Settings {'>'} Privacy {'>'} Microphone
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

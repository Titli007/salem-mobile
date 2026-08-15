import React, { useState } from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { Audio } from 'expo-av';

export function SimpleRecordingTest() {
  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [status, setStatus] = useState<string>('Ready');

  const startRecording = async () => {
    try {
      setStatus('Requesting permissions...');
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        setStatus('Permission denied');
        return;
      }

      setStatus('Setting audio mode...');
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      setStatus('Creating recording...');
      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      setRecording(newRecording);
      setIsRecording(true);
      setStatus('Recording...');
    } catch (error) {
      console.error('Failed to start recording:', error);
      setStatus(`Error: ${(error as any)?.message}`);
    }
  };

  const stopRecording = async () => {
    if (!recording) {
      setStatus('No recording to stop');
      return;
    }

    try {
      setStatus('Stopping recording...');
      
      // Get URI before stopping
      const uri = recording.getURI();
      console.log('Recording URI:', uri);
      
      setStatus('Stopping...');
      await recording.stopAsync();
      
      setStatus('Getting status...');
      const recordingStatus = await recording.getStatusAsync();
      console.log('Recording status:', recordingStatus);
      
      setStatus('Unloading...');
      await recording.unloadAsync();
      
      setRecording(null);
      setIsRecording(false);
      setStatus(`Stopped! URI: ${uri}`);
      
      Alert.alert('Recording Complete', `URI: ${uri}`);
    } catch (error) {
      console.error('Failed to stop recording:', error);
      setStatus(`Stop Error: ${(error as any)?.message}`);
    }
  };

  const cleanup = async () => {
    if (recording) {
      try {
        await recording.stopAsync();
        await recording.unloadAsync();
      } catch (e) {
        console.log('Cleanup error:', e);
      }
      setRecording(null);
      setIsRecording(false);
      setStatus('Cleaned up');
    }
  };

  return (
    <View className="flex-1 bg-dark p-4">
      <Text className="text-light text-2xl font-bold mb-4">Simple Recording Test</Text>
      
      <View className="bg-night rounded-lg p-4 mb-4">
        <Text className="text-light mb-2">Status: {status}</Text>
        <Text className="text-light/70 text-sm">
          Recording: {isRecording ? 'Yes' : 'No'}
        </Text>
        {recording && (
          <Text className="text-light/70 text-sm">
            Has recording object: Yes
          </Text>
        )}
      </View>

      <View className="flex-row gap-4 mb-4">
        <Pressable
          onPress={startRecording}
          disabled={isRecording}
          className="bg-red-500 px-4 py-2 rounded-lg flex-1"
        >
          <Text className="text-white font-semibold text-center">
            Start Recording
          </Text>
        </Pressable>
        
        <Pressable
          onPress={stopRecording}
          disabled={!isRecording}
          className="bg-sky px-4 py-2 rounded-lg flex-1"
        >
          <Text className="text-white font-semibold text-center">
            Stop Recording
          </Text>
        </Pressable>
      </View>

      <Pressable
        onPress={cleanup}
        className="bg-yellow-600 px-4 py-2 rounded-lg"
      >
        <Text className="text-white font-semibold text-center">
          Force Cleanup
        </Text>
      </Pressable>
    </View>
  );
}

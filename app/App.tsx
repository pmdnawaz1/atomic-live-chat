import React, { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import { useSettingsStore } from './src/store/settingsStore';
import { useTheme } from './src/theme';
import { flushWriteBackQueue } from './src/memory/background';
import { isDevToolsEnabled, writeDevBackup } from './src/dev';

export default function App() {
  const appearance = useSettingsStore((s) => s.appearance);
  const theme = useTheme();

  // Settings → Appearance. 'unspecified' hands control back to the phone.
  useEffect(() => {
    Appearance.setColorScheme(appearance === 'system' ? 'unspecified' : appearance);
  }, [appearance]);

  // Persist any queued memory write-backs when the app backgrounds, so no
  // turn is lost if the OS suspends us before the idle flush runs.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') void flushWriteBackQueue();
    });
    return () => sub.remove();
  }, []);

  // Debug builds only: keep a copy of the conversations in the app's own
  // sandbox so the desktop analysis pipeline can pull it (adb run-as).
  useEffect(() => {
    if (!isDevToolsEnabled()) return;
    void writeDevBackup();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void writeDevBackup();
    });
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
      <SafeAreaProvider>
        <RootNavigator />
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ChatScreen from '../chat/ChatScreen';
import BrowserScreen from '../browser/BrowserScreen';
import ModelsScreen from '../models/ModelsScreen';
import SettingsScreen from '../settings/SettingsScreen';
import MemoryScreen from '../memory/MemoryScreen';
import OnboardingScreen from '../onboarding/OnboardingScreen';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';
import { linking, resolveInitialRoute } from './linking';

/**
 * ChatGPT-style shell: the chat is the home screen and everything else
 * (browser, models, settings) is pushed from the sidebar — no tab bar.
 */
export type RootStackParamList = {
  Chat: { pendingContext?: { label: string; block: string } } | undefined;
  Browser: { url?: string } | undefined;
  Models: undefined;
  /** `importUrl` pre-fills (and auto-runs) the share-link import (deep link). */
  Settings: { importUrl?: string } | undefined;
  Memory: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const theme = useTheme();
  const hasOnboarded = useSettingsStore((s) => s.hasOnboarded);
  const [hasHydrated, setHasHydrated] = useState(() => useSettingsStore.persist.hasHydrated());

  useEffect(() => {
    if (hasHydrated) return;
    return useSettingsStore.persist.onFinishHydration(() => setHasHydrated(true));
  }, [hasHydrated]);

  const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: theme.bg,
      card: theme.bg,
      border: theme.border,
      text: theme.text,
      primary: theme.accent,
    },
  };

  const route = resolveInitialRoute(hasHydrated, hasOnboarded);
  if (route === 'loading') {
    // Persist still reading MMKV: hold a blank themed frame rather than
    // flashing OnboardingScreen at returning users.
    return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
  }

  return (
    <NavigationContainer theme={navTheme} linking={linking}>
      {route === 'app' ? (
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: theme.bg },
          }}
        >
          <Stack.Screen name="Chat" component={ChatScreen} />
          <Stack.Screen name="Browser" component={BrowserScreen} />
          <Stack.Screen name="Models" component={ModelsScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Memory" component={MemoryScreen} />
        </Stack.Navigator>
      ) : (
        <OnboardingScreen />
      )}
    </NavigationContainer>
  );
}

import React from 'react';
import { Text } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import ChatScreen from '../chat/ChatScreen';
import BrowserScreen from '../browser/BrowserScreen';
import ModelsScreen from '../models/ModelsScreen';
import SettingsScreen from '../settings/SettingsScreen';
import OnboardingScreen from '../onboarding/OnboardingScreen';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';

export type RootTabParamList = {
  Chat: undefined;
  Browser: { url?: string } | undefined;
  Models: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const TAB_ICONS: Record<string, string> = {
  Chat: '💬',
  Browser: '🌐',
  Models: '🧠',
  Settings: '⚙️',
};

export default function RootNavigator() {
  const theme = useTheme();
  const hasOnboarded = useSettingsStore((s) => s.hasOnboarded);

  const navTheme = {
    ...(theme.scheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(theme.scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
      background: theme.bg,
      card: theme.bgElevated,
      border: theme.border,
      text: theme.text,
      primary: theme.accent,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      {hasOnboarded ? (
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: theme.accent,
            tabBarInactiveTintColor: theme.textMuted,
            tabBarStyle: { backgroundColor: theme.bgElevated, borderTopColor: theme.border },
            tabBarIcon: () => <Text style={{ fontSize: 20 }}>{TAB_ICONS[route.name]}</Text>,
          })}
        >
          <Tab.Screen
            name="Chat"
            component={ChatScreen}
            options={{ tabBarAccessibilityLabel: 'Chat tab' }}
          />
          <Tab.Screen
            name="Browser"
            component={BrowserScreen}
            options={{ tabBarAccessibilityLabel: 'Browser tab' }}
          />
          <Tab.Screen
            name="Models"
            component={ModelsScreen}
            options={{ tabBarAccessibilityLabel: 'Models tab' }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ tabBarAccessibilityLabel: 'Settings tab' }}
          />
        </Tab.Navigator>
      ) : (
        <OnboardingScreen />
      )}
    </NavigationContainer>
  );
}

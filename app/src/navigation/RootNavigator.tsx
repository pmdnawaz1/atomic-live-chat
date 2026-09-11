import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import ChatScreen from '../chat/ChatScreen';
import BrowserScreen from '../browser/BrowserScreen';
import ModelsScreen from '../models/ModelsScreen';
import SettingsScreen from '../settings/SettingsScreen';

const Tab = createBottomTabNavigator();

export default function RootNavigator() {
  return (
    <NavigationContainer>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Chat" component={ChatScreen} />
        <Tab.Screen name="Browser" component={BrowserScreen} />
        <Tab.Screen name="Models" component={ModelsScreen} />
        <Tab.Screen name="Settings" component={SettingsScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

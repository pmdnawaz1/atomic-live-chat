import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';

const POINTS = [
  {
    emoji: '📱',
    title: 'Private by design',
    body: 'Models run on your phone. Chats, settings, and API keys stay on-device, encrypted — nothing you type ever touches our server.',
  },
  {
    emoji: '🧠',
    title: 'Pick a small model first',
    body: 'On first chat the app downloads your chosen model (hundreds of MB) from Hugging Face and caches it. That download happens once per model.',
  },
  {
    emoji: '🌐',
    title: 'Fresh answers via web search',
    body: 'Models go stale the day training ends. Toggle the 🌐 button (or ask about anything current) and answers get grounded in live web results with cited sources.',
  },
];

/** First-run explanation; shown once until dismissed. */
export default function OnboardingScreen() {
  const theme = useTheme();
  const setOnboarded = useSettingsStore((s) => s.setOnboarded);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.bg }]}
      edges={['top', 'bottom']}
    >
      <Text style={[styles.header, { color: theme.text }]}>Personal Smart AI</Text>
      <Text style={[styles.sub, { color: theme.textMuted }]}>
        A local assistant with a live-web memory.
      </Text>
      {POINTS.map((p) => (
        <View key={p.title} style={styles.point}>
          <Text style={styles.emoji}>{p.emoji}</Text>
          <View style={styles.pointText}>
            <Text style={[styles.pointTitle, { color: theme.text }]}>{p.title}</Text>
            <Text style={[styles.pointBody, { color: theme.textMuted }]}>{p.body}</Text>
          </View>
        </View>
      ))}
      <Pressable
        style={[styles.button, { backgroundColor: theme.accent }]}
        onPress={() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setOnboarded(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Get started"
      >
        <Text style={styles.buttonText}>Get started</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  header: { fontSize: 28, fontWeight: '800', textAlign: 'center' },
  sub: { fontSize: 14, textAlign: 'center', marginTop: 6, marginBottom: 28 },
  point: { flexDirection: 'row', gap: 14, marginBottom: 20 },
  emoji: { fontSize: 28 },
  pointText: { flex: 1 },
  pointTitle: { fontSize: 16, fontWeight: '700' },
  pointBody: { fontSize: 13, marginTop: 4, lineHeight: 19 },
  button: { borderRadius: 14, paddingVertical: 14, marginTop: 12 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});

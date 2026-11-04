import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';
import { probe } from '../logging/probes';
import { Icon, type IconName } from '../ui/Icon';

const POINTS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'shield-checkmark-outline',
    title: 'Private by design',
    body: 'Models run on your phone. Chats, settings and keys stay on this device — nothing you type touches our server.',
  },
  {
    icon: 'cloud-download-outline',
    title: 'One-time model download',
    body: 'Your first chat downloads the model (a few hundred MB) once. After that it works fully offline.',
  },
  {
    icon: 'globe-outline',
    title: 'Fresh answers with Search',
    body: 'Tap Search in the composer, or ask about anything current, to ground answers in live web results with sources.',
  },
];

/** First-run explanation; shown once until dismissed. */
export default function OnboardingScreen() {
  const theme = useTheme();
  const setOnboarded = useSettingsStore((s) => s.setOnboarded);

  React.useEffect(() => {
    probe('nav.onboarding');
  }, []);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.bg }]}
      edges={['top', 'bottom']}
    >
      <View style={styles.body}>
        <View style={[styles.logo, { backgroundColor: theme.accent }]}>
          <Icon name="sparkles" size={28} color={theme.textOnAccent} />
        </View>
        <Text style={[styles.header, { color: theme.text }]}>Personal Smart AI</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          A private assistant that lives on your phone.
        </Text>
        {POINTS.map((p, i) => (
          <Animated.View
            key={p.title}
            entering={FadeInDown.delay(120 + i * 90).duration(320)}
            style={styles.point}
          >
            <Icon name={p.icon} size={24} />
            <View style={styles.pointText}>
              <Text style={[styles.pointTitle, { color: theme.text }]}>{p.title}</Text>
              <Text style={[styles.pointBody, { color: theme.textMuted }]}>{p.body}</Text>
            </View>
          </Animated.View>
        ))}
      </View>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: theme.accent },
          pressed && { opacity: 0.85 },
        ]}
        onPress={() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          probe('onboarding.complete');
          setOnboarded(true);
        }}
        accessibilityRole="button"
        accessibilityLabel="Continue"
      >
        <Text style={[styles.buttonText, { color: theme.textOnAccent }]}>Continue</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24, paddingBottom: 16 },
  body: { flex: 1, justifyContent: 'center' },
  logo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  header: { fontSize: 30, fontWeight: '700' },
  sub: { fontSize: 16, marginTop: 6, marginBottom: 32 },
  point: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  pointText: { flex: 1 },
  pointTitle: { fontSize: 16, fontWeight: '600' },
  pointBody: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  button: { borderRadius: 28, height: 52, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
});

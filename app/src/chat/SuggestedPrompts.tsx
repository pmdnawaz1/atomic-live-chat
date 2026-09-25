import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Persona } from '../types';
import { useTheme } from '../theme';

export default function SuggestedPrompts({
  persona,
  onPick,
}: {
  persona: Persona;
  onPick: (prompt: string) => void;
}) {
  const theme = useTheme();

  return (
    <Animated.View entering={FadeInUp.duration(280)} style={styles.container}>
      <Text style={styles.emoji}>{persona.emoji}</Text>
      <Text style={[styles.title, { color: theme.text }]}>{persona.label}</Text>
      <Text style={[styles.subtitle, { color: theme.textMuted }]}>{persona.description}</Text>

      <ScrollView contentContainerStyle={styles.chips}>
        {persona.suggestedPrompts.map((prompt) => (
          <Pressable
            key={prompt}
            style={[styles.chip, { backgroundColor: theme.bgInput, borderColor: theme.border }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onPick(prompt);
            }}
          >
            <Text style={[styles.chipText, { color: theme.text }]}>{prompt}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emoji: { fontSize: 40, marginBottom: 8 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  subtitle: { fontSize: 13, textAlign: 'center', marginBottom: 20 },
  chips: { width: '100%', gap: 10 },
  chip: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  chipText: { fontSize: 14 },
});

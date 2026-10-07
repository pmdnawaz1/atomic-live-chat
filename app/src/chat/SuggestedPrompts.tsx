import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Persona } from '../types';
import { useTheme } from '../theme';
import { Icon } from '../ui/Icon';

/** Empty-chat state: centered greeting, starter cards docked above the composer. */
export default function SuggestedPrompts({
  persona,
  onPick,
}: {
  persona: Persona;
  onPick: (prompt: string) => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <Animated.View entering={FadeIn.duration(260)} style={styles.center}>
        <View style={[styles.badge, { borderColor: theme.border }]}>
          <Icon name={persona.icon} size={22} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>What can I help with?</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>{persona.description}</Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(280)}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.cards}
        >
          {persona.suggestedPrompts.map((prompt) => (
            <Pressable
              key={prompt}
              style={({ pressed }) => [
                styles.card,
                { backgroundColor: pressed ? theme.bgPressed : theme.bgInput },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onPick(prompt);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Ask: ${prompt}`}
            >
              <Text style={[styles.cardText, { color: theme.text }]} numberOfLines={3}>
                {prompt}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'space-between', paddingBottom: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 24, fontWeight: '600', textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  cards: { paddingHorizontal: 12, gap: 8 },
  card: {
    width: 190,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
    minHeight: 64,
  },
  cardText: { fontSize: 14, lineHeight: 19 },
});

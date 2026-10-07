import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme';
import { Icon, type IconName } from '../ui/Icon';

/**
 * Pre-first-token placeholder: a pulsing dot like ChatGPT's, plus a status
 * line ("Searching the web…") so a slow search or long prompt prefill on a
 * small phone model never looks like a frozen screen.
 */
export default function TypingIndicator({
  label,
  icon,
}: {
  label?: string;
  icon?: IconName;
}) {
  const theme = useTheme();
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(withTiming(0.6, { duration: 550 }), withTiming(1, { duration: 550 })),
      -1,
      true
    );
  }, [scale]);

  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={styles.row}>
      {label ? (
        <Animated.View entering={FadeIn.duration(200)} style={styles.status}>
          {icon ? <Icon name={icon} size={15} color={theme.textMuted} /> : null}
          <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.dot, { backgroundColor: theme.text }, dotStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 14 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});

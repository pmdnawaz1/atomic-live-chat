import React, { useEffect, useState } from 'react';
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
import { formatWaitDuration } from './chatLogic';

/**
 * The words a turn cycles through when no stage label fits yet, like
 * "Thinking…". The first render always shows the first verb so a slow
 * reply on a small phone model never looks like a frozen screen.
 */
export const WORKING_VERBS = ['Thinking…', 'Working on it…', 'Composing…', 'Almost there…'];

/** How long one verb stays before the next one fades in. */
const VERB_INTERVAL_MS = 2600;

/**
 * Pre-first-token placeholder: a pulsing dot plus a status line, so a slow
 * search, a long prompt prefill, or a model load never looks frozen.
 *
 * With a stage label ("Searching the web…") the text is announced to screen
 * readers when it changes. Without one, the verb line reads "Working" once
 * instead of announcing every swap.
 */
export default function TypingIndicator({
  label,
  icon,
  showElapsed = false,
  startedAt,
  verbs = WORKING_VERBS,
}: {
  label?: string;
  icon?: IconName;
  showElapsed?: boolean;
  startedAt?: number;
  verbs?: string[];
}) {
  const theme = useTheme();
  const [started] = useState(() => startedAt ?? Date.now());
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, Date.now() - started));
  const [verbIndex, setVerbIndex] = useState(0);

  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(
      withSequence(withTiming(0.6, { duration: 550 }), withTiming(1, { duration: 550 })),
      -1,
      true
    );
  }, [scale]);

  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    if (!label && verbs.length > 1) {
      const timer = setInterval(
        () => setVerbIndex((i) => (i + 1) % verbs.length),
        VERB_INTERVAL_MS
      );
      return () => clearInterval(timer);
    }
  }, [label, verbs]);

  useEffect(() => {
    if (!showElapsed) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - started), 1000);
    return () => clearInterval(timer);
  }, [showElapsed, started]);

  const text = label ?? verbs[verbIndex] ?? '';

  return (
    <View style={styles.row} accessible={!label} accessibilityLabel={label ?? 'Working'}>
      <Animated.View entering={FadeIn.duration(200)} key={label ?? verbIndex} style={styles.status}>
        {icon ? <Icon name={icon} size={15} color={theme.textMuted} /> : null}
        <Text
          style={[styles.label, { color: theme.textMuted }]}
          accessibilityLiveRegion={label ? 'polite' : undefined}
        >
          {text}
        </Text>
      </Animated.View>
      {showElapsed ? (
        <Text style={[styles.label, styles.elapsed, { color: theme.textMuted }]}>
          · {formatWaitDuration(elapsedMs)}
        </Text>
      ) : null}
      <Animated.View style={[styles.dot, { backgroundColor: theme.text }, dotStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 14 },
  elapsed: { fontSize: 12 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});

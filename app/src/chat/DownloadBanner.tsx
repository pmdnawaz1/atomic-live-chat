import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme';
import { Icon } from '../ui/Icon';

export default function DownloadBanner({
  label,
  progress,
  isError,
  indeterminate,
  children,
}: {
  label: string;
  progress: number;
  isError?: boolean;
  /** Loading into memory — no meaningful percentage, just show activity. */
  indeterminate?: boolean;
  /** Optional trailing controls (pause/resume/cancel). */
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  const width = useSharedValue(0);

  useEffect(() => {
    const target = indeterminate ? 100 : Math.max(0, Math.min(1, progress)) * 100;
    width.value = withTiming(target, { duration: indeterminate ? 1200 : 200 });
  }, [progress, indeterminate, width]);

  const barStyle = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  return (
    <View style={[styles.container, { backgroundColor: theme.bgInput }]}>
      <View style={styles.row}>
        <Icon
          name={
            isError
              ? 'alert-circle-outline'
              : indeterminate
                ? 'hardware-chip-outline'
                : 'cloud-download-outline'
          }
          size={16}
          color={isError ? theme.danger : theme.textMuted}
        />
        <Text
          style={[styles.label, { color: isError ? theme.danger : theme.text }]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {children}
      </View>
      {!isError && (
        <View style={[styles.track, { backgroundColor: theme.bgPressed }]}>
          <Animated.View style={[styles.fill, { backgroundColor: theme.text }, barStyle]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    gap: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, fontSize: 13 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
});

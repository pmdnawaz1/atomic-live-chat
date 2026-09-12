import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export default function DownloadBanner({
  label,
  progress,
  isError,
}: {
  label: string;
  progress: number;
  isError?: boolean;
}) {
  const width = useSharedValue(0);

  useEffect(() => {
    width.value = withTiming(Math.max(0, Math.min(1, progress)) * 100, { duration: 200 });
  }, [progress, width]);

  const barStyle = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  return (
    <View style={[styles.container, isError && styles.containerError]}>
      <Text style={styles.label}>{label}</Text>
      {!isError && (
        <View style={styles.track}>
          <Animated.View style={[styles.fill, barStyle]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#fef3c7',
    gap: 6,
  },
  containerError: { backgroundColor: '#fee2e2' },
  label: { fontSize: 12, color: '#333' },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#fde68a',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: '#d97706',
    borderRadius: 2,
  },
});

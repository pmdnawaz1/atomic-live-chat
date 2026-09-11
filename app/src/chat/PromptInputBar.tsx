import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function useTapScale() {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const onPressIn = () => {
    scale.value = withTiming(0.9, { duration: 90 });
  };
  const onPressOut = () => {
    scale.value = withSpring(1, { damping: 12, stiffness: 200 });
  };
  return { style, onPressIn, onPressOut };
}

function GroundingToggle({ active, onPress }: { active: boolean; onPress: () => void }) {
  const theme = useTheme();
  const progress = useSharedValue(active ? 1 : 0);
  const tap = useTapScale();

  React.useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, { duration: 180 });
  }, [active, progress]);

  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [theme.bgInput, theme.accentMuted]),
  }));

  return (
    <AnimatedPressable
      style={[styles.groundingToggle, style, tap.style]}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      onPressIn={tap.onPressIn}
      onPressOut={tap.onPressOut}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: active }}
      accessibilityLabel="Ground answer with live web search"
    >
      <Text style={styles.groundingToggleText}>🌐</Text>
    </AnimatedPressable>
  );
}

function SendButton({
  disabled,
  busy,
  onPress,
  onStop,
}: {
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
  onStop?: () => void;
}) {
  const theme = useTheme();
  const tap = useTapScale();
  const progress = useSharedValue(disabled ? 0 : 1);

  React.useEffect(() => {
    progress.value = withTiming(disabled ? 0 : 1, { duration: 150 });
  }, [disabled, progress]);

  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [theme.accentMuted, theme.accent]),
  }));

  if (busy) {
    return (
      <AnimatedPressable
        style={[styles.sendButton, { backgroundColor: theme.danger }, tap.style]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onStop?.();
        }}
        onPressIn={tap.onPressIn}
        onPressOut={tap.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Stop generating"
      >
        <View style={styles.stopIcon} />
      </AnimatedPressable>
    );
  }

  return (
    <AnimatedPressable
      style={[styles.sendButton, style, tap.style]}
      disabled={disabled}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      onPressIn={tap.onPressIn}
      onPressOut={tap.onPressOut}
      accessibilityRole="button"
      accessibilityLabel="Send message"
      accessibilityState={{ disabled }}
    >
      <Text style={styles.sendArrow}>↑</Text>
    </AnimatedPressable>
  );
}

export default function PromptInputBar({
  value,
  onChangeText,
  onSubmit,
  onStop,
  canSend,
  busy,
  groundingOn,
  onToggleGrounding,
  placeholder = 'Message…',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  canSend: boolean;
  busy: boolean;
  groundingOn: boolean;
  onToggleGrounding: () => void;
  placeholder?: string;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.inputRow, { borderTopColor: theme.border, backgroundColor: theme.bg }]}>
      <GroundingToggle active={groundingOn} onPress={onToggleGrounding} />
      <TextInput
        style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        multiline
      />
      <SendButton disabled={!canSend} busy={busy} onPress={onSubmit} onStop={onStop} />
    </View>
  );
}

const styles = StyleSheet.create({
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  groundingToggle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groundingToggleText: { fontSize: 18 },
  input: {
    flex: 1,
    maxHeight: 120,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendArrow: { color: '#fff', fontWeight: '700', fontSize: 18 },
  stopIcon: { width: 12, height: 12, borderRadius: 3, backgroundColor: '#fff' },
});

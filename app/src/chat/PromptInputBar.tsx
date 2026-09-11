import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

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
  const progress = useSharedValue(active ? 1 : 0);
  const tap = useTapScale();

  React.useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, { duration: 180 });
  }, [active, progress]);

  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], ['#f0f0f0', '#dbeafe']),
  }));

  return (
    <AnimatedPressable
      style={[styles.groundingToggle, style, tap.style]}
      onPress={onPress}
      onPressIn={tap.onPressIn}
      onPressOut={tap.onPressOut}
      hitSlop={6}
    >
      <Text style={styles.groundingToggleText}>🌐</Text>
    </AnimatedPressable>
  );
}

function SendButton({
  disabled,
  busy,
  onPress,
}: {
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const tap = useTapScale();
  const progress = useSharedValue(disabled ? 0 : 1);

  React.useEffect(() => {
    progress.value = withTiming(disabled ? 0 : 1, { duration: 150 });
  }, [disabled, progress]);

  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], ['#93c5fd', '#2563eb']),
  }));

  return (
    <AnimatedPressable
      style={[styles.sendButton, style, tap.style]}
      disabled={disabled}
      onPress={onPress}
      onPressIn={tap.onPressIn}
      onPressOut={tap.onPressOut}
    >
      <Text style={styles.sendButtonText}>{busy ? '···' : 'Send'}</Text>
    </AnimatedPressable>
  );
}

export default function PromptInputBar({
  value,
  onChangeText,
  onSubmit,
  canSend,
  busy,
  groundingOn,
  onToggleGrounding,
  placeholder = 'Ask anything…',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  canSend: boolean;
  busy: boolean;
  groundingOn: boolean;
  onToggleGrounding: () => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.inputRow}>
      <GroundingToggle active={groundingOn} onPress={onToggleGrounding} />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#999"
        multiline
      />
      <SendButton disabled={!canSend} busy={busy} onPress={onSubmit} />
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
    borderTopColor: '#ddd',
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
    backgroundColor: '#f0f0f0',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendButton: {
    minWidth: 64,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
  },
  sendButtonText: { color: '#fff', fontWeight: '600' },
});

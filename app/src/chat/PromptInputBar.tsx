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

function GroundingToggle({
  active,
  disabled,
  onPress,
}: {
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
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
      style={[styles.groundingToggle, style, tap.style, disabled && styles.toggleDisabled]}
      onPress={() => {
        if (disabled) return;
        Haptics.selectionAsync();
        onPress();
      }}
      onPressIn={tap.onPressIn}
      onPressOut={tap.onPressOut}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: active, disabled }}
      accessibilityLabel={
        disabled
          ? 'Web search grounding unavailable while offline'
          : 'Ground answer with live web search'
      }
    >
      <Text style={styles.groundingToggleText}>{disabled ? '🚫' : '🌐'}</Text>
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

/** A paste that grows the input by this much at once is treated as a long paste. */
const LONG_PASTE_CHARS = 400;

export default function PromptInputBar({
  value,
  onChangeText,
  onSubmit,
  onStop,
  onBlur,
  onAttach,
  canSend,
  busy,
  groundingOn,
  groundingDisabled,
  onToggleGrounding,
  placeholder = 'Message…',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  onBlur?: () => void;
  onAttach?: () => void;
  canSend: boolean;
  busy: boolean;
  groundingOn: boolean;
  groundingDisabled?: boolean;
  onToggleGrounding: () => void;
  placeholder?: string;
}) {
  const theme = useTheme();
  const prevLen = React.useRef(value.length);
  const [pastedChars, setPastedChars] = React.useState<number | null>(null);

  const handleChange = (v: string) => {
    if (v.length - prevLen.current > LONG_PASTE_CHARS) {
      setPastedChars(v.length);
    } else if (v.length === 0) {
      setPastedChars(null);
    }
    prevLen.current = v.length;
    onChangeText(v);
  };

  return (
    <View>
      {pastedChars !== null && (
        <View style={[styles.pasteChip, { borderTopColor: theme.border }]}>
          <Text style={[styles.pasteChipText, { color: theme.textMuted }]}>
            📎 Pasted {pastedChars.toLocaleString()} chars — sent as full context
          </Text>
          <Pressable
            onPress={() => setPastedChars(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Dismiss paste notice"
          >
            <Text style={[styles.pasteChipX, { color: theme.textMuted }]}>×</Text>
          </Pressable>
        </View>
      )}
      <View style={[styles.inputRow, { borderTopColor: theme.border, backgroundColor: theme.bg }]}>
        <GroundingToggle
          active={groundingOn}
          disabled={groundingDisabled}
          onPress={onToggleGrounding}
        />
        {onAttach && (
          <Pressable
            style={styles.attachButton}
            onPress={onAttach}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Attach a text file as context"
          >
            <Text style={styles.attachText}>📎</Text>
          </Pressable>
        )}
        <TextInput
          style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
          value={value}
          onChangeText={handleChange}
          onBlur={onBlur}
          placeholder={placeholder}
          placeholderTextColor={theme.textMuted}
          multiline
        />
        <SendButton disabled={!canSend} busy={busy} onPress={onSubmit} onStop={onStop} />
      </View>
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
  toggleDisabled: { opacity: 0.45 },
  attachButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachText: { fontSize: 18 },
  pasteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pasteChipText: { flex: 1, fontSize: 12 },
  pasteChipX: { fontSize: 18, fontWeight: '700' },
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

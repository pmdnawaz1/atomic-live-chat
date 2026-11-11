import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme';
import { Icon } from '../ui/Icon';
import { useKeyboardVisible } from '../ui/useKeyboard';
import { SLASH_COMMANDS } from '../personas';
import { longPasteDelta } from './chatLogic';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function useTapScale() {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const onPressIn = () => {
    scale.set(withTiming(0.9, { duration: 90 }));
  };
  const onPressOut = () => {
    scale.set(withSpring(1, { damping: 12, stiffness: 200 }));
  };
  return { style, onPressIn, onPressOut };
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

  if (busy) {
    return (
      <AnimatedPressable
        style={[styles.sendButton, { backgroundColor: theme.accent }, tap.style]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onStop?.();
        }}
        onPressIn={tap.onPressIn}
        onPressOut={tap.onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Stop generating"
      >
        <View style={[styles.stopIcon, { backgroundColor: theme.textOnAccent }]} />
      </AnimatedPressable>
    );
  }

  return (
    <AnimatedPressable
      style={[
        styles.sendButton,
        { backgroundColor: disabled ? theme.bgPressed : theme.accent },
        tap.style,
      ]}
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
      <Icon name="arrow-up" size={20} color={disabled ? theme.textFaint : theme.textOnAccent} />
    </AnimatedPressable>
  );
}

export default function PromptInputBar({
  value,
  onChangeText,
  onSubmit,
  onStop,
  onBlur,
  onAttach,
  attaching,
  attachmentLabel,
  onRemoveAttachment,
  canSend,
  busy,
  groundingOn,
  groundingDisabled,
  onToggleGrounding,
  placeholder = 'Ask anything',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  onBlur?: () => void;
  onAttach?: () => void;
  /** File picked, text being extracted (render + OCR takes seconds). */
  attaching?: boolean;
  /** Saved page / file / canvas text riding along with the next message. */
  attachmentLabel?: string;
  onRemoveAttachment?: () => void;
  canSend: boolean;
  busy: boolean;
  groundingOn: boolean;
  groundingDisabled?: boolean;
  onToggleGrounding: () => void;
  placeholder?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const prevLen = React.useRef(value.length);
  const [pastedChars, setPastedChars] = React.useState<number | null>(null);

  const handleChange = (v: string) => {
    const delta = longPasteDelta(prevLen.current, v.length);
    if (delta !== null) {
      setPastedChars(delta);
    } else if (v.length === 0) {
      setPastedChars(null);
    }
    prevLen.current = v.length;
    onChangeText(v);
  };

  const chips: {
    key: string;
    icon: 'document-text-outline' | 'clipboard-outline';
    label: string;
    onRemove: () => void;
  }[] = [];
  if (attachmentLabel && onRemoveAttachment) {
    chips.push({
      key: 'attachment',
      icon: 'document-text-outline',
      label: attachmentLabel,
      onRemove: onRemoveAttachment,
    });
  }
  if (pastedChars !== null) {
    chips.push({
      key: 'paste',
      icon: 'clipboard-outline',
      label: `Pasted text · ${pastedChars.toLocaleString()} chars`,
      onRemove: () => setPastedChars(null),
    });
  }

  // Slash-command menu: shown while the draft is just "/" or a partial command
  // name. Picking one inserts "/cmd " so the user types the text it acts on.
  const slashMatches = /^\/\w*$/.test(value)
    ? Object.entries(SLASH_COMMANDS).filter(([cmd]) => cmd.startsWith(value.toLowerCase()))
    : [];

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: theme.bg,
          paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8),
        },
      ]}
    >
      {slashMatches.length > 0 && (
        <View
          style={[
            styles.slashMenu,
            { backgroundColor: theme.bgElevated, borderColor: theme.border },
          ]}
        >
          {slashMatches.map(([cmd, { label }]) => (
            <Pressable
              key={cmd}
              onPress={() => {
                Haptics.selectionAsync();
                handleChange(`${cmd} `);
              }}
              style={({ pressed }) => [
                styles.slashRow,
                pressed && { backgroundColor: theme.bgPressed },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${label} command`}
            >
              <Text style={[styles.slashCmd, { color: theme.text }]}>{cmd}</Text>
              <Text style={[styles.slashLabel, { color: theme.textMuted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View
        style={[styles.composer, { backgroundColor: theme.bgInput, borderColor: theme.border }]}
      >
        {chips.map((chip) => (
          <View key={chip.key} style={[styles.chip, { backgroundColor: theme.bgPressed }]}>
            <Icon name={chip.icon} size={16} color={theme.textMuted} />
            <Text style={[styles.chipText, { color: theme.text }]} numberOfLines={1}>
              {chip.label}
            </Text>
            <Pressable
              onPress={chip.onRemove}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${chip.label}`}
            >
              <Icon name="close" size={16} color={theme.textMuted} />
            </Pressable>
          </View>
        ))}
        <TextInput
          style={[styles.input, { color: theme.text }]}
          value={value}
          onChangeText={handleChange}
          onBlur={onBlur}
          placeholder={placeholder}
          placeholderTextColor={theme.textFaint}
          multiline
          textAlignVertical="top"
        />
        <View style={styles.toolbar}>
          {onAttach && (
            <Pressable
              style={({ pressed }) => [
                styles.toolButton,
                { borderColor: theme.border },
                pressed && { backgroundColor: theme.bgPressed },
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                onAttach();
              }}
              hitSlop={4}
              disabled={attaching}
              accessibilityRole="button"
              accessibilityLabel="Attach a PDF, image, or text file as context"
              accessibilityState={{ busy: attaching }}
            >
              {attaching ? (
                <ActivityIndicator size={22} color={theme.textMuted} />
              ) : (
                <Icon name="add" size={22} />
              )}
            </Pressable>
          )}
          <Pressable
            style={({ pressed }) => [
              styles.searchChip,
              { borderColor: groundingOn ? 'transparent' : theme.border },
              groundingOn && { backgroundColor: theme.highlightBg },
              pressed && !groundingOn && { backgroundColor: theme.bgPressed },
              groundingDisabled && styles.disabled,
            ]}
            onPress={() => {
              if (groundingDisabled) return;
              Haptics.selectionAsync();
              onToggleGrounding();
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: groundingOn, disabled: groundingDisabled }}
            accessibilityLabel={
              groundingDisabled
                ? 'Web search unavailable while offline'
                : 'Search the web for this answer'
            }
          >
            <Icon
              name="globe-outline"
              size={17}
              color={groundingOn ? theme.highlight : theme.textMuted}
            />
            <Text
              style={[
                styles.searchText,
                { color: groundingOn ? theme.highlight : theme.textMuted },
              ]}
            >
              Search
            </Text>
          </Pressable>
          <View style={styles.spacer} />
          <SendButton disabled={!canSend} busy={busy} onPress={onSubmit} onStop={onStop} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 6 },
  slashMenu: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    marginBottom: 8,
  },
  slashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  slashCmd: { fontSize: 15, fontWeight: '600', fontFamily: 'monospace' },
  slashLabel: { fontSize: 14 },
  composer: {
    borderRadius: 28,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    minHeight: 40,
    maxHeight: 160,
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
  },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 2 },
  toolButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchText: { fontSize: 14, fontWeight: '500' },
  disabled: { opacity: 0.4 },
  spacer: { flex: 1 },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopIcon: { width: 12, height: 12, borderRadius: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginHorizontal: 4,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
  },
  chipText: { fontSize: 13, flexShrink: 1 },
});

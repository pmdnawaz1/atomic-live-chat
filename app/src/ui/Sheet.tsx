import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Icon, type IconName } from './Icon';
import { useTheme } from '../theme';

/**
 * Bottom sheet with a grab handle, rounded top and a dimmed backdrop. The ONLY
 * place a raw Modal may be used (enforced by eslint) — every sheet, dialog
 * and full-screen pane in the app goes through here so they all behave
 * identically.
 *
 * Deliberately no open/close animation: the panel and backdrop appear and
 * vanish instantly. The slide/fade transition used to jump on real devices,
 * so it was removed rather than tuned.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  scroll = true,
  maxHeight = '85%',
  fullScreen = false,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  scroll?: boolean;
  maxHeight?: ViewStyle['maxHeight'];
  /** Full-height pane (editor, results list) — same motion, no handle/radius. */
  fullScreen?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={StyleSheet.absoluteFill}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.overlay }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </View>
      <KeyboardAvoidingView style={styles.wrap} behavior="padding" pointerEvents="box-none">
        <View
          style={[
            styles.sheet,
            fullScreen && styles.fullScreen,
            {
              backgroundColor: fullScreen ? theme.bg : theme.bgElevated,
              paddingBottom: insets.bottom + 8,
              maxHeight: fullScreen ? '100%' : maxHeight,
            },
          ]}
        >
          {!fullScreen && <View style={[styles.handle, { backgroundColor: theme.textFaint }]} />}
          {title ? <Text style={[styles.title, { color: theme.text }]}>{title}</Text> : null}
          {scroll ? (
            <ScrollView bounces={false} contentContainerStyle={styles.content}>
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.content, fullScreen && styles.contentFull]}>{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Rounded group of rows, iOS/ChatGPT-settings style. */
export function ListGroup({
  title,
  footer,
  children,
  style,
}: {
  title?: string;
  footer?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, style]}>
      {title ? <Text style={[styles.groupTitle, { color: theme.textMuted }]}>{title}</Text> : null}
      <View
        style={[
          styles.groupBody,
          { backgroundColor: theme.scheme === 'dark' ? theme.bgElevated : theme.bgInput },
        ]}
      >
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 && <View style={[styles.separator, { backgroundColor: theme.border }]} />}
            {child}
          </View>
        ))}
      </View>
      {footer ? (
        <Text style={[styles.groupFooter, { color: theme.textFaint }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  selected,
  destructive,
  chevron,
  disabled,
  right,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  selected?: boolean;
  destructive?: boolean;
  chevron?: boolean;
  disabled?: boolean;
  right?: React.ReactNode;
}) {
  const theme = useTheme();
  const color = destructive ? theme.danger : theme.text;
  return (
    <Pressable
      disabled={!onPress || disabled}
      onPress={() => {
        Haptics.selectionAsync();
        onPress?.();
      }}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: theme.bgPressed },
        disabled && styles.disabled,
      ]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={20} color={color} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        {/* Title/subtitle wrap freely: at large Dynamic Type sizes the min-height row grows instead of truncating. */}
        <Text style={[styles.rowTitle, { color }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: theme.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[styles.rowValue, { color: theme.textMuted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {selected ? <Icon name="checkmark" size={20} color={theme.text} /> : null}
      {chevron ? <Icon name="chevron-forward" size={18} color={theme.textFaint} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
  },
  fullScreen: {
    flex: 1,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingTop: 0,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    opacity: 0.5,
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  content: { paddingHorizontal: 16, paddingBottom: 8 },
  contentFull: { flex: 1, paddingHorizontal: 0, paddingBottom: 0 },
  group: { marginBottom: 20 },
  groupTitle: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 8,
    marginLeft: 4,
  },
  groupBody: { borderRadius: 16, overflow: 'hidden' },
  groupFooter: { fontSize: 12, marginTop: 6, marginHorizontal: 4, lineHeight: 17 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    minHeight: 52,
    paddingVertical: 10,
  },
  rowIcon: { width: 22, alignItems: 'center' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 16 },
  rowSubtitle: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  rowValue: { fontSize: 15, maxWidth: '45%' },
  disabled: { opacity: 0.4 },
});

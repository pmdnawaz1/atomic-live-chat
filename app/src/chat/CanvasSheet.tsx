import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { shareTextAsFile } from '../export/exportThread';
import { useTheme } from '../theme';

/**
 * Canvas/artifact-style surface (P2): a generated document or code block
 * opened out of the chat flow into a dedicated editable pane. Editing here
 * never mutates history — Copy/Share take the text out, and "Use as context"
 * attaches it to the next reply via the normal pending-context path.
 */
export default function CanvasSheet({
  visible,
  title,
  initialText,
  onClose,
  onUseAsContext,
}: {
  visible: boolean;
  title: string;
  initialText: string;
  onClose: () => void;
  onUseAsContext: (label: string, text: string) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);

  // Reset the draft whenever a different block is opened.
  React.useEffect(() => {
    if (visible) {
      setText(initialText);
      setCopied(false);
    }
  }, [visible, initialText]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.bg }]}
        edges={['top', 'bottom']}
      >
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close canvas"
          >
            <Text style={[styles.close, { color: theme.accent }]}>‹ Chat</Text>
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              onUseAsContext(title, text);
              onClose();
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Use canvas text as context for next reply"
          >
            <Text style={[styles.action, { color: theme.accent }]}>Use as context</Text>
          </Pressable>
        </View>

        <TextInput
          style={[styles.editor, { backgroundColor: theme.bgElevated, color: theme.text }]}
          value={text}
          onChangeText={setText}
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          textAlignVertical="top"
          accessibilityLabel="Canvas editor"
        />

        <View style={styles.footer}>
          <Pressable
            style={[styles.button, { backgroundColor: theme.accentMuted }]}
            onPress={async () => {
              await Clipboard.setStringAsync(text);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            accessibilityRole="button"
            accessibilityLabel="Copy canvas text"
          >
            <Text style={[styles.buttonText, { color: theme.accent }]}>
              {copied ? 'Copied ✓' : 'Copy'}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.button, { backgroundColor: theme.accentMuted }]}
            onPress={async () => {
              Haptics.selectionAsync();
              await shareTextAsFile(title || 'canvas', text);
            }}
            accessibilityRole="button"
            accessibilityLabel="Share canvas text as a file"
          >
            <Text style={[styles.buttonText, { color: theme.accent }]}>Share</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  close: { fontSize: 15, fontWeight: '600' },
  title: { flex: 1, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  action: { fontSize: 14, fontWeight: '600' },
  editor: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    fontFamily: 'Menlo, Courier',
  },
  footer: { flexDirection: 'row', gap: 10, padding: 16 },
  button: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
});

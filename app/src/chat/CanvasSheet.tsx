import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { shareTextAsFile } from '../export/exportThread';
import { useTheme } from '../theme';
import { Icon, IconButton } from '../ui/Icon';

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

  // Reset the draft whenever a different block is opened (adjusting state
  // during render, React's recommended alternative to a resetting effect).
  const [openedWith, setOpenedWith] = useState({ visible, initialText });
  if (openedWith.visible !== visible || openedWith.initialText !== initialText) {
    setOpenedWith({ visible, initialText });
    if (visible) {
      setText(initialText);
      setCopied(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.bg }]}
        edges={['top', 'bottom']}
      >
        <View style={styles.header}>
          <IconButton name="close" size={24} label="Close canvas" onPress={onClose} />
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
            <Text style={[styles.action, { color: theme.text }]}>Use in chat</Text>
          </Pressable>
        </View>

        <TextInput
          style={[styles.editor, { backgroundColor: theme.bgInput, color: theme.text }]}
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
            style={[styles.button, { backgroundColor: theme.bgInput }]}
            onPress={async () => {
              await Clipboard.setStringAsync(text);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            accessibilityRole="button"
            accessibilityLabel="Copy canvas text"
          >
            <Icon name={copied ? 'checkmark' : 'copy-outline'} size={18} />
            <Text style={[styles.buttonText, { color: theme.text }]}>
              {copied ? 'Copied' : 'Copy'}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.button, { backgroundColor: theme.bgInput }]}
            onPress={async () => {
              Haptics.selectionAsync();
              await shareTextAsFile(title || 'canvas', text);
            }}
            accessibilityRole="button"
            accessibilityLabel="Share canvas text as a file"
          >
            <Icon name="share-outline" size={18} />
            <Text style={[styles.buttonText, { color: theme.text }]}>Share</Text>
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
    paddingLeft: 6,
    paddingRight: 16,
    height: 56,
    gap: 8,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  action: { fontSize: 14, fontWeight: '600' },
  editor: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 16,
    padding: 14,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'monospace',
  },
  footer: { flexDirection: 'row', gap: 10, padding: 16 },
  button: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    borderRadius: 24,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
});

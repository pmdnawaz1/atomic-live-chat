import React, { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewProps } from 'react-native-webview';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { shareTextAsFile } from '../export/exportThread';
import { useTheme } from '../theme';
import { Icon, IconButton } from '../ui/Icon';
import { CANVAS_ORIGIN_WHITELIST, hasUnsavedCanvasEdits } from './chatLogic';

const WebViewComponent = WebView as unknown as React.ComponentType<WebViewProps>;

/**
 * Canvas/artifact-style surface (P2): a generated document or code block
 * opened out of the chat flow into a dedicated editable pane with interactive
 * preview support via WebView.
 */
export default function CanvasSheet({
  visible,
  title,
  initialText,
  language,
  onClose,
  onUseAsContext,
}: {
  visible: boolean;
  title: string;
  initialText: string;
  language?: string;
  onClose: () => void;
  onUseAsContext: (label: string, text: string) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<'code' | 'preview'>('code');

  // Reset the draft whenever a different block is opened
  const [openedWith, setOpenedWith] = useState({ visible, initialText });
  if (openedWith.visible !== visible || openedWith.initialText !== initialText) {
    setOpenedWith({ visible, initialText });
    if (visible) {
      setText(initialText);
      setCopied(false);
      const isHtmlSvg =
        language === 'html' ||
        language === 'svg' ||
        language === 'xml' ||
        /^\s*<(!DOCTYPE|html|svg|div)/i.test(initialText);
      setMode(isHtmlSvg ? 'preview' : 'code');
    }
  }

  const renderHtmlSource = () => {
    const trimmed = text.trim();
    if (/^\s*<!DOCTYPE\s+html/i.test(trimmed) || /^\s*<html/i.test(trimmed)) {
      return { html: trimmed };
    }
    if (/^\s*<svg/i.test(trimmed)) {
      return {
        html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; background-color: ${theme.bg}; color: ${theme.text}; }</style></head><body>${trimmed}</body></html>`,
      };
    }
    return {
      html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body { margin: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: ${theme.bg}; color: ${theme.text}; line-height: 1.5; }</style></head><body>${trimmed}</body></html>`,
    };
  };

  const requestClose = () => {
    if (hasUnsavedCanvasEdits(initialText, text)) {
      Alert.alert('Discard changes?', 'Your canvas edits will be lost.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onClose },
      ]);
    } else {
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={requestClose}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.bg }]}
        edges={['top', 'bottom']}
      >
        <View style={styles.header}>
          <IconButton name="close" size={24} label="Close canvas" onPress={requestClose} />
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

        <View style={[styles.tabBar, { backgroundColor: theme.bgInput }]}>
          <Pressable
            style={[
              styles.tab,
              mode === 'code' && [styles.activeTab, { backgroundColor: theme.bgElevated }],
            ]}
            onPress={() => {
              Haptics.selectionAsync();
              setMode('code');
            }}
            accessibilityRole="button"
            accessibilityLabel="Show code editor"
          >
            <Icon
              name="code-slash-outline"
              size={16}
              color={mode === 'code' ? theme.text : theme.textMuted}
            />
            <Text
              style={[styles.tabText, { color: mode === 'code' ? theme.text : theme.textMuted }]}
            >
              Code
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.tab,
              mode === 'preview' && [styles.activeTab, { backgroundColor: theme.bgElevated }],
            ]}
            onPress={() => {
              Haptics.selectionAsync();
              setMode('preview');
            }}
            accessibilityRole="button"
            accessibilityLabel="Show interactive preview"
          >
            <Icon
              name="eye-outline"
              size={16}
              color={mode === 'preview' ? theme.text : theme.textMuted}
            />
            <Text
              style={[styles.tabText, { color: mode === 'preview' ? theme.text : theme.textMuted }]}
            >
              Preview
            </Text>
          </Pressable>
        </View>

        {mode === 'code' ? (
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
        ) : (
          <View style={[styles.previewContainer, { backgroundColor: theme.bgInput }]}>
            <WebViewComponent
              source={renderHtmlSource()}
              style={styles.previewWebview}
              originWhitelist={CANVAS_ORIGIN_WHITELIST}
              javaScriptEnabled
              domStorageEnabled
            />
          </View>
        )}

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
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    padding: 3,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    gap: 6,
  },
  activeTab: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: { fontSize: 13, fontWeight: '600' },
  editor: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 16,
    padding: 14,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: 'monospace',
  },
  previewContainer: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 16,
    overflow: 'hidden',
  },
  previewWebview: { flex: 1, backgroundColor: 'transparent' },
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

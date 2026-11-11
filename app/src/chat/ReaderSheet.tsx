import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '../ui/Sheet';
import { IconButton } from '../ui/Icon';
import { useTheme } from '../theme';
import { cleanAssistantReply } from '../llm/sanitize';
import { messageMarkdownStyles } from './MessageBubble';

/**
 * Full-screen reader for a single long message: the same markdown the bubble
 * renders, without the surrounding chat chrome. Offered from the bubble's
 * reader action (see shouldOfferReader in chatLogic.ts).
 */
export default function ReaderSheet({
  visible,
  onClose,
  title,
  text,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  text: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Sheet visible onClose={onClose} fullScreen scroll={false}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderColor: theme.border }]}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        <IconButton name="close" size={24} label="Close reader" onPress={onClose} />
      </View>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <Markdown style={messageMarkdownStyles(theme)}>{cleanAssistantReply(text)}</Markdown>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 17, fontWeight: '600', flex: 1 },
  body: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
});

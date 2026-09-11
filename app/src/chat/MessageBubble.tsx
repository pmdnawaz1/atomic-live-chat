import React, { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ChatMessage } from '../types';
import { useTheme, Theme } from '../theme';

function StreamingCursor({ color }: { color: string }) {
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(withTiming(0, { duration: 450 }), withTiming(1, { duration: 450 })),
      -1,
      true
    );
  }, [opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return <Animated.View style={[styles.cursor, { backgroundColor: color }, style]} />;
}

function CodeBlock({ content, language, theme }: { content: string; language?: string; theme: Theme }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    await Clipboard.setStringAsync(content);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <View style={[styles.codeBlock, { backgroundColor: theme.bgCode }]}>
      <View style={styles.codeHeader}>
        <Text style={styles.codeLang}>{language || 'code'}</Text>
        <Pressable onPress={copy} hitSlop={8}>
          <Text style={styles.codeCopy}>{copied ? 'Copied ✓' : 'Copy'}</Text>
        </Pressable>
      </View>
      <Text style={styles.codeText}>{content}</Text>
    </View>
  );
}

export default function MessageBubble({
  message,
  isStreaming = false,
  onLongPress,
}: {
  message: ChatMessage;
  isStreaming?: boolean;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const isUser = message.role === 'user';

  const trimFence = (content: string) =>
    content.endsWith('\n') ? content.slice(0, -1) : content;

  const markdownRules = {
    fence: (node: { key: string; content: string; sourceInfo?: string }) => (
      <CodeBlock
        key={node.key}
        content={trimFence(node.content)}
        language={node.sourceInfo}
        theme={theme}
      />
    ),
    code_block: (node: { key: string; content: string }) => (
      <CodeBlock key={node.key} content={trimFence(node.content)} theme={theme} />
    ),
  };

  return (
    <Animated.View
      entering={FadeInDown.duration(220).springify().damping(18)}
      style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}
    >
      <Pressable
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onLongPress?.();
        }}
        delayLongPress={280}
        style={[
          styles.bubble,
          { backgroundColor: isUser ? theme.bgBubbleUser : theme.bgBubbleAssistant },
        ]}
      >
        {isUser ? (
          <Text style={styles.textUser}>{message.content}</Text>
        ) : (
          <View style={styles.assistantContent}>
            <Markdown style={markdownStyles(theme)} rules={markdownRules}>
              {message.content || ' '}
            </Markdown>
            {isStreaming && <StreamingCursor color={theme.text} />}
          </View>
        )}
        {!!message.citations?.length && (
          <View style={styles.citations}>
            {message.citations.map((c, i) => (
              <Pressable key={c.url + i} onPress={() => Linking.openURL(c.url)}>
                <Text style={[styles.citation, { color: theme.accent }]} numberOfLines={1}>
                  [{i + 1}] {c.title}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, marginVertical: 4, flexDirection: 'row' },
  rowUser: { justifyContent: 'flex-end' },
  rowAssistant: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  textUser: { color: '#fff', fontSize: 15, lineHeight: 21 },
  assistantContent: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' },
  cursor: {
    width: 7,
    height: 15,
    marginLeft: 2,
    marginBottom: 2,
    borderRadius: 1,
  },
  citations: { marginTop: 8, gap: 2 },
  citation: { fontSize: 11 },
  codeBlock: { borderRadius: 8, marginVertical: 4, overflow: 'hidden', width: '100%' },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  codeLang: { color: '#9ca3af', fontSize: 11, textTransform: 'lowercase' },
  codeCopy: { color: '#93c5fd', fontSize: 12, fontWeight: '600' },
  codeText: {
    color: '#f9fafb',
    fontFamily: 'Menlo, Courier',
    fontSize: 13,
    padding: 10,
  },
});

const markdownStyles = (theme: Theme) => ({
  body: { color: theme.text, fontSize: 15, lineHeight: 21 },
  paragraph: { marginTop: 0, marginBottom: 4 },
  code_inline: {
    backgroundColor: theme.bgInput,
    color: theme.text,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  bullet_list: { marginBottom: 4 },
  ordered_list: { marginBottom: 4 },
  link: { color: theme.accent },
});

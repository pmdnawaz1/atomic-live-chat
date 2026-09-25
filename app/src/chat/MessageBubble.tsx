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
import { MessageNode } from '../types';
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

function CodeBlock({
  content,
  language,
  theme,
  onOpen,
}: {
  content: string;
  language?: string;
  theme: Theme;
  onOpen?: (content: string, language?: string) => void;
}) {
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
        <View style={styles.codeActions}>
          {onOpen && (
            <Pressable
              onPress={() => onOpen(content, language)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open in canvas editor"
            >
              <Text style={styles.codeCopy}>⤢ Open</Text>
            </Pressable>
          )}
          <Pressable
            onPress={copy}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Copy code"
          >
            <Text style={styles.codeCopy}>{copied ? 'Copied ✓' : 'Copy'}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.codeText}>{content}</Text>
    </View>
  );
}

function VersionNav({
  index,
  count,
  onPrev,
  onNext,
  isUser,
}: {
  index: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
  isUser: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.versionNav, isUser ? styles.versionNavUser : styles.versionNavAssistant]}>
      <Pressable
        onPress={onPrev}
        disabled={index === 0}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Previous version"
      >
        <Text
          style={[styles.versionNavArrow, { color: index === 0 ? theme.textMuted : theme.accent }]}
        >
          ‹
        </Text>
      </Pressable>
      <Text style={[styles.versionNavLabel, { color: theme.textMuted }]}>
        {index + 1}/{count}
      </Text>
      <Pressable
        onPress={onNext}
        disabled={index === count - 1}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Next version"
      >
        <Text
          style={[
            styles.versionNavArrow,
            { color: index === count - 1 ? theme.textMuted : theme.accent },
          ]}
        >
          ›
        </Text>
      </Pressable>
    </View>
  );
}

interface MessageBubbleProps {
  message: MessageNode;
  isStreaming?: boolean;
  onLongPress?: () => void;
  /** Opens a citation inside the app's browser tab. Defaults to the system browser. */
  onOpenUrl?: (url: string) => void;
  /** Opens a code block in the canvas editor. */
  onOpenCanvas?: (content: string, language?: string) => void;
  versionIndex?: number;
  versionCount?: number;
  onPrevVersion?: () => void;
  onNextVersion?: () => void;
}

function MessageBubble({
  message,
  isStreaming = false,
  onLongPress,
  onOpenUrl,
  onOpenCanvas,
  versionIndex,
  versionCount,
  onPrevVersion,
  onNextVersion,
}: MessageBubbleProps) {
  const theme = useTheme();
  const isUser = message.role === 'user';

  const trimFence = (content: string) => (content.endsWith('\n') ? content.slice(0, -1) : content);

  const markdownRules = {
    fence: (node: { key: string; content: string; sourceInfo?: string }) => (
      <CodeBlock
        key={node.key}
        content={trimFence(node.content)}
        language={node.sourceInfo}
        theme={theme}
        onOpen={onOpenCanvas}
      />
    ),
    code_block: (node: { key: string; content: string }) => (
      <CodeBlock
        key={node.key}
        content={trimFence(node.content)}
        theme={theme}
        onOpen={onOpenCanvas}
      />
    ),
  };

  return (
    <Animated.View
      entering={FadeInDown.duration(220).springify().damping(18)}
      style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}
    >
      <View style={isUser ? styles.columnUser : styles.columnAssistant}>
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={280}
          accessibilityRole="button"
          accessibilityLabel={`${isUser ? 'Your' : 'Assistant'} message. Long-press for actions.`}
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
                <Pressable
                  key={c.url + i}
                  onPress={() => (onOpenUrl ? onOpenUrl(c.url) : Linking.openURL(c.url))}
                  accessibilityRole="link"
                  accessibilityLabel={`Source ${i + 1}: ${c.title}`}
                >
                  <Text style={[styles.citation, { color: theme.accent }]} numberOfLines={1}>
                    [{i + 1}] {c.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </Pressable>
        {versionIndex !== undefined &&
          versionCount !== undefined &&
          onPrevVersion &&
          onNextVersion && (
            <VersionNav
              index={versionIndex}
              count={versionCount}
              onPrev={onPrevVersion}
              onNext={onNextVersion}
              isUser={isUser}
            />
          )}
      </View>
    </Animated.View>
  );
}

function areEqual(prev: MessageBubbleProps, next: MessageBubbleProps): boolean {
  return (
    prev.message === next.message &&
    prev.isStreaming === next.isStreaming &&
    prev.onOpenUrl === next.onOpenUrl &&
    prev.onOpenCanvas === next.onOpenCanvas &&
    prev.versionIndex === next.versionIndex &&
    prev.versionCount === next.versionCount
  );
}

// Streaming updates one node's content ~15x/sec; without this memoization
// every bubble in the list would re-render (and re-parse its markdown) on
// every flush instead of just the one actually changing.
export default React.memo(MessageBubble, areEqual);

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, marginVertical: 4, flexDirection: 'row' },
  rowUser: { justifyContent: 'flex-end' },
  rowAssistant: { justifyContent: 'flex-start' },
  columnUser: { maxWidth: '85%', alignItems: 'flex-end' },
  columnAssistant: { maxWidth: '85%', alignItems: 'flex-start' },
  bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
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
  codeActions: { flexDirection: 'row', gap: 12 },
  codeLang: { color: '#9ca3af', fontSize: 11, textTransform: 'lowercase' },
  codeCopy: { color: '#93c5fd', fontSize: 12, fontWeight: '600' },
  codeText: {
    color: '#f9fafb',
    fontFamily: 'Menlo, Courier',
    fontSize: 13,
    padding: 10,
  },
  versionNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  versionNavUser: { justifyContent: 'flex-end' },
  versionNavAssistant: { justifyContent: 'flex-start' },
  versionNavArrow: { fontSize: 16, fontWeight: '700', paddingHorizontal: 4 },
  versionNavLabel: { fontSize: 11 },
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

import React, { useEffect } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { MessageNode } from '../types';
import { useTheme, Theme } from '../theme';
import { Icon, IconButton, type IconName } from '../ui/Icon';
import { cleanAssistantReply } from '../llm/sanitize';
import { sameCallbackPresence, shouldOfferReader } from './chatLogic';
import { probe } from '../logging/probes';

/** ChatGPT-style pulsing dot shown at the end of a reply while it streams. */
function StreamingDot({ color }: { color: string }) {
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withSequence(withTiming(0.6, { duration: 500 }), withTiming(1, { duration: 500 })),
      -1,
      true
    );
  }, [scale]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return <Animated.View style={[styles.streamingDot, { backgroundColor: color }, style]} />;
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
    <View style={[styles.codeBlock, { backgroundColor: theme.bgCode, borderColor: theme.border }]}>
      <View style={styles.codeHeader}>
        <Text style={styles.codeLang}>{language || 'code'}</Text>
        <View style={styles.codeActions}>
          {onOpen && (
            <Pressable
              onPress={() => onOpen(content, language)}
              hitSlop={8}
              style={styles.codeAction}
              accessibilityRole="button"
              accessibilityLabel="Open in canvas editor"
            >
              <Icon name="expand-outline" size={14} color="#b4b4b4" />
              <Text style={styles.codeActionText}>Open</Text>
            </Pressable>
          )}
          <Pressable
            onPress={copy}
            hitSlop={8}
            style={styles.codeAction}
            accessibilityRole="button"
            accessibilityLabel="Copy code"
          >
            <Icon name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#b4b4b4" />
            <Text style={styles.codeActionText}>{copied ? 'Copied' : 'Copy'}</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text style={styles.codeText} selectable>
          {content}
        </Text>
      </ScrollView>
    </View>
  );
}

function VersionNav({
  index,
  count,
  onPrev,
  onNext,
}: {
  index: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.versionNav}>
      <IconButton
        name="chevron-back"
        size={16}
        label="Previous version"
        onPress={onPrev}
        disabled={index === 0}
        color={theme.textMuted}
        style={styles.smallButton}
      />
      <Text style={[styles.versionNavLabel, { color: theme.textMuted }]}>
        {index + 1}/{count}
      </Text>
      <IconButton
        name="chevron-forward"
        size={16}
        label="Next version"
        onPress={onNext}
        disabled={index === count - 1}
        color={theme.textMuted}
        style={styles.smallButton}
      />
    </View>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const ATTACHMENT_ICONS = {
  pdf: 'document-text-outline',
  image: 'image-outline',
  text: 'document-outline',
  file: 'attach-outline',
} as const satisfies Record<string, IconName>;

export interface MessageBubbleProps {
  message: MessageNode;
  isStreaming?: boolean;
  onLongPress?: () => void;
  /** Opens a citation inside the app's browser. Defaults to the system browser. */
  onOpenUrl?: (url: string) => void;
  /** Opens a code block in the canvas editor. */
  onOpenCanvas?: (content: string, language?: string) => void;
  onRegenerate?: () => void;
  onShare?: () => void;
  /** Opens a long message in the full-screen reader. */
  onOpenReader?: () => void;
  /**
   * Opens an attachment: the file itself from the bubble (`file`), the
   * extracted text from Sources (`text`).
   */
  onOpenAttachment?: (
    attachment: NonNullable<MessageNode['attachment']>,
    view: 'file' | 'text'
  ) => void;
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
  onRegenerate,
  onShare,
  onOpenReader,
  onOpenAttachment,
  versionIndex,
  versionCount,
  onPrevVersion,
  onNextVersion,
}: MessageBubbleProps) {
  const theme = useTheme();
  const isUser = message.role === 'user';
  const [copied, setCopied] = React.useState(false);
  const hasVersions =
    versionIndex !== undefined && versionCount !== undefined && onPrevVersion && onNextVersion;
  const attachment = message.attachment;
  const thumbUri =
    attachment?.thumb ?? (attachment?.kind === 'image' ? attachment.file : undefined);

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

  if (isUser) {
    return (
      <Animated.View entering={FadeIn.duration(180)} style={styles.userRow}>
        {attachment ? (
          <Pressable
            onPress={() => onOpenAttachment?.(attachment, 'file')}
            disabled={!onOpenAttachment}
            accessibilityRole="button"
            accessibilityLabel={`Attached file: ${attachment.label}. Opens preview.`}
            style={styles.attachmentPreview}
          >
            {thumbUri ? (
              <Image
                source={{ uri: thumbUri }}
                style={styles.attachmentThumb}
                resizeMode="cover"
                accessible={false}
              />
            ) : null}
            <View style={styles.attachmentRow}>
              <Icon
                name={ATTACHMENT_ICONS[attachment.kind ?? 'file']}
                size={14}
                color={theme.textMuted}
              />
              <Text style={[styles.attachmentLabel, { color: theme.textMuted }]} numberOfLines={1}>
                {attachment.label}
              </Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={280}
          accessibilityRole="button"
          accessibilityLabel="Your message. Long-press for actions."
          style={[styles.userBubble, { backgroundColor: theme.bgBubbleUser }]}
        >
          <Text style={[styles.userText, { color: theme.text }]}>{message.content}</Text>
        </Pressable>
        {hasVersions && (
          <VersionNav
            index={versionIndex}
            count={versionCount}
            onPrev={onPrevVersion}
            onNext={onNextVersion}
          />
        )}
      </Animated.View>
    );
  }

  const content = cleanAssistantReply(message.content);
  const done = !isStreaming && content.length > 0;

  const copy = async () => {
    await Clipboard.setStringAsync(content);
    probe('chat.copy');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.assistantRow}>
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={280}
        accessibilityRole="button"
        accessibilityLabel="Assistant message. Long-press for actions."
      >
        {content ? (
          <Markdown style={messageMarkdownStyles(theme)} rules={markdownRules}>
            {content}
          </Markdown>
        ) : null}
        {isStreaming && <StreamingDot color={theme.text} />}
      </Pressable>

      {(!!message.citations?.length || !!attachment) && done && (
        <View>
          {message.citationsStale ? (
            <Text style={[styles.staleCaption, { color: theme.textFaint }]}>
              Cached results — may be outdated
            </Text>
          ) : null}
          {attachment ? (
            <Pressable
              onPress={() => onOpenAttachment?.(attachment, 'text')}
              disabled={!onOpenAttachment}
              style={({ pressed }) => [
                styles.sourceChip,
                styles.attachmentChip,
                { backgroundColor: pressed ? theme.bgPressed : theme.bgInput },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Attached file: ${attachment.label}. Opens extracted text.`}
            >
              <Icon
                name={ATTACHMENT_ICONS[attachment.kind ?? 'file']}
                size={14}
                color={theme.textMuted}
              />
              <Text style={[styles.sourceText, { color: theme.text }]} numberOfLines={1}>
                {attachment.label}
              </Text>
            </Pressable>
          ) : null}
          {!!message.citations?.length && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sources}
            >
              {message.citations.map((c, i) => (
                <Pressable
                  key={c.url + i}
                  onPress={() => (onOpenUrl ? onOpenUrl(c.url) : Linking.openURL(c.url))}
                  style={({ pressed }) => [
                    styles.sourceChip,
                    { backgroundColor: pressed ? theme.bgPressed : theme.bgInput },
                  ]}
                  accessibilityRole="link"
                  accessibilityLabel={`Source ${i + 1}: ${c.title}`}
                >
                  <Text style={[styles.sourceIndex, { color: theme.textMuted }]}>{i + 1}</Text>
                  <Text style={[styles.sourceText, { color: theme.text }]} numberOfLines={1}>
                    {hostOf(c.url)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {done && (
        <View style={styles.actions}>
          <IconButton
            name={copied ? 'checkmark' : 'copy-outline'}
            size={18}
            label="Copy"
            onPress={() => void copy()}
            color={theme.textMuted}
            style={styles.smallButton}
          />
          {onRegenerate && (
            <IconButton
              name="refresh-outline"
              size={18}
              label="Regenerate"
              onPress={onRegenerate}
              color={theme.textMuted}
              style={styles.smallButton}
            />
          )}
          {onShare && (
            <IconButton
              name="share-outline"
              size={18}
              label="Share"
              onPress={onShare}
              color={theme.textMuted}
              style={styles.smallButton}
            />
          )}
          {onOpenReader && shouldOfferReader(content) && (
            <IconButton
              name="reader-outline"
              size={18}
              label="Open in reader"
              onPress={onOpenReader}
              color={theme.textMuted}
              style={styles.smallButton}
            />
          )}
          {onLongPress && (
            <IconButton
              name="ellipsis-horizontal"
              size={18}
              label="More actions"
              onPress={onLongPress}
              color={theme.textMuted}
              style={styles.smallButton}
            />
          )}
          {hasVersions && (
            <VersionNav
              index={versionIndex}
              count={versionCount}
              onPrev={onPrevVersion}
              onNext={onNextVersion}
            />
          )}
        </View>
      )}
    </Animated.View>
  );
}

export function areEqual(prev: MessageBubbleProps, next: MessageBubbleProps): boolean {
  // Action callbacks compare by presence: availability (regenerate while
  // streaming, version nav) must propagate, but per-render closures must not
  // defeat memoization.
  return (
    prev.message === next.message &&
    prev.isStreaming === next.isStreaming &&
    prev.onOpenUrl === next.onOpenUrl &&
    prev.onOpenCanvas === next.onOpenCanvas &&
    prev.versionIndex === next.versionIndex &&
    prev.versionCount === next.versionCount &&
    sameCallbackPresence(prev.onRegenerate, next.onRegenerate) &&
    sameCallbackPresence(prev.onShare, next.onShare) &&
    sameCallbackPresence(prev.onOpenReader, next.onOpenReader) &&
    sameCallbackPresence(prev.onOpenAttachment, next.onOpenAttachment) &&
    sameCallbackPresence(prev.onLongPress, next.onLongPress) &&
    sameCallbackPresence(prev.onPrevVersion, next.onPrevVersion) &&
    sameCallbackPresence(prev.onNextVersion, next.onNextVersion)
  );
}

// Streaming updates one node's content ~15x/sec; without this memoization
// every bubble in the list would re-render (and re-parse its markdown) on
// every flush instead of just the one actually changing.
export default React.memo(MessageBubble, areEqual);

const styles = StyleSheet.create({
  userRow: { paddingHorizontal: 16, marginVertical: 10, alignItems: 'flex-end' },
  userBubble: {
    maxWidth: '82%',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  userText: { fontSize: 16, lineHeight: 23 },
  attachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  attachmentLabel: { fontSize: 13, flexShrink: 1 },
  attachmentPreview: { maxWidth: '82%', alignItems: 'flex-end', gap: 6 },
  attachmentThumb: { width: 200, height: 120, borderRadius: 10 },
  attachmentChip: { marginBottom: 6, maxWidth: 260 },
  assistantRow: { paddingHorizontal: 16, marginVertical: 6 },
  streamingDot: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
  sources: { gap: 6, paddingTop: 4, paddingBottom: 2 },
  staleCaption: { fontSize: 11, paddingTop: 6 },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 10,
    height: 28,
    maxWidth: 200,
  },
  sourceIndex: { fontSize: 11, fontWeight: '700' },
  sourceText: { fontSize: 12, fontWeight: '500', flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', marginLeft: -8, marginTop: 2 },
  smallButton: { width: 34, height: 34, borderRadius: 17 },
  codeBlock: {
    borderRadius: 12,
    marginVertical: 8,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#2f2f2f',
  },
  codeActions: { flexDirection: 'row', gap: 14 },
  codeAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeActionText: { color: '#b4b4b4', fontSize: 12 },
  codeLang: { color: '#b4b4b4', fontSize: 12 },
  codeText: {
    color: '#ececec',
    fontFamily: 'monospace',
    fontSize: 13,
    lineHeight: 19,
    padding: 12,
  },
  versionNav: { flexDirection: 'row', alignItems: 'center' },
  versionNavLabel: { fontSize: 12, fontVariant: ['tabular-nums'] },
});

export const messageMarkdownStyles = (theme: Theme) => ({
  body: { color: theme.text, fontSize: 16, lineHeight: 25 },
  paragraph: { marginTop: 0, marginBottom: 10 },
  heading1: { fontSize: 22, fontWeight: '700' as const, marginTop: 8, marginBottom: 8 },
  heading2: { fontSize: 19, fontWeight: '700' as const, marginTop: 8, marginBottom: 6 },
  heading3: { fontSize: 17, fontWeight: '600' as const, marginTop: 6, marginBottom: 4 },
  strong: { fontWeight: '700' as const },
  code_inline: {
    backgroundColor: theme.bgInput,
    color: theme.text,
    borderRadius: 5,
    paddingHorizontal: 5,
    fontFamily: 'monospace',
    fontSize: 14,
  },
  bullet_list: { marginBottom: 8 },
  ordered_list: { marginBottom: 8 },
  list_item: { marginBottom: 4 },
  blockquote: {
    backgroundColor: 'transparent',
    borderLeftColor: theme.border,
    borderLeftWidth: 3,
    paddingHorizontal: 12,
    marginLeft: 0,
  },
  hr: { backgroundColor: theme.border, marginVertical: 12 },
  link: { color: theme.link, textDecorationLine: 'none' as const },
  table: { borderColor: theme.border, borderRadius: 8 },
  tr: { borderColor: theme.border },
  th: { padding: 8 },
  td: { padding: 8 },
});

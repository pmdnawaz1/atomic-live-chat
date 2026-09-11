import React, { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Markdown from 'react-native-markdown-display';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ChatMessage } from '../types';

function StreamingCursor() {
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(withTiming(0, { duration: 450 }), withTiming(1, { duration: 450 })),
      -1,
      true
    );
  }, [opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return <Animated.View style={[styles.cursor, style]} />;
}

export default function MessageBubble({
  message,
  isStreaming = false,
}: {
  message: ChatMessage;
  isStreaming?: boolean;
}) {
  const isUser = message.role === 'user';

  return (
    <Animated.View
      entering={FadeInDown.duration(220).springify().damping(18)}
      style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}
    >
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
        {isUser ? (
          <Text style={styles.textUser}>{message.content}</Text>
        ) : (
          <View style={styles.assistantContent}>
            <Markdown style={markdownStyles}>{message.content || ' '}</Markdown>
            {isStreaming && <StreamingCursor />}
          </View>
        )}
        {!!message.citations?.length && (
          <View style={styles.citations}>
            {message.citations.map((c, i) => (
              <Pressable key={c.url + i} onPress={() => Linking.openURL(c.url)}>
                <Text style={styles.citation} numberOfLines={1}>
                  [{i + 1}] {c.title}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, marginVertical: 4, flexDirection: 'row' },
  rowUser: { justifyContent: 'flex-end' },
  rowAssistant: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { backgroundColor: '#2563eb' },
  bubbleAssistant: { backgroundColor: '#f0f0f0' },
  textUser: { color: '#fff', fontSize: 15, lineHeight: 21 },
  assistantContent: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap' },
  cursor: {
    width: 7,
    height: 15,
    marginLeft: 2,
    marginBottom: 2,
    backgroundColor: '#111',
    borderRadius: 1,
  },
  citations: { marginTop: 8, gap: 2 },
  citation: { fontSize: 11, color: '#2563eb' },
});

const markdownStyles = {
  body: { color: '#111', fontSize: 15, lineHeight: 21 },
  paragraph: { marginTop: 0, marginBottom: 4 },
  code_inline: {
    backgroundColor: '#e5e5e5',
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  code_block: {
    backgroundColor: '#1f2937',
    color: '#f9fafb',
    borderRadius: 8,
    padding: 10,
  },
  fence: {
    backgroundColor: '#1f2937',
    color: '#f9fafb',
    borderRadius: 8,
    padding: 10,
  },
  bullet_list: { marginBottom: 4 },
  ordered_list: { marginBottom: 4 },
};

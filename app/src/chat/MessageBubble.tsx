import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChatMessage } from '../types';

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
        <Text style={isUser ? styles.textUser : styles.textAssistant}>{message.content}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, marginVertical: 4, flexDirection: 'row' },
  rowUser: { justifyContent: 'flex-end' },
  rowAssistant: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleUser: { backgroundColor: '#2563eb' },
  bubbleAssistant: { backgroundColor: '#f0f0f0' },
  textUser: { color: '#fff', fontSize: 15 },
  textAssistant: { color: '#111', fontSize: 15 },
  citations: { marginTop: 8, gap: 2 },
  citation: { fontSize: 11, color: '#2563eb' },
});

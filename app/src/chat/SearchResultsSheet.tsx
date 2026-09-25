import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { SearchResult } from '../types';
import { useTheme } from '../theme';

/**
 * User-facing search results ("here are the results, pick one" — PLAN.md
 * §3). Opened from the 🔍 action on a user message. Each result can be
 * opened in the in-app browser, link-copied, or fetched as grounding context
 * for the next reply.
 */
export default function SearchResultsSheet({
  visible,
  query,
  results,
  loading,
  onClose,
  onOpenUrl,
  onUseAsContext,
}: {
  visible: boolean;
  query: string;
  results: SearchResult[];
  loading: boolean;
  onClose: () => void;
  onOpenUrl: (url: string) => void;
  onUseAsContext: (result: SearchResult) => void;
}) {
  const theme = useTheme();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: theme.text }]}>Web results</Text>
              <Text style={[styles.query, { color: theme.textMuted }]} numberOfLines={2}>
                {query}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close search results"
            >
              <Text style={[styles.close, { color: theme.accent }]}>Done</Text>
            </Pressable>
          </View>

          {loading ? (
            <Text style={[styles.status, { color: theme.textMuted }]}>Searching…</Text>
          ) : results.length === 0 ? (
            <Text style={[styles.status, { color: theme.textMuted }]}>No results found.</Text>
          ) : (
            <FlatList
              data={results}
              keyExtractor={(r, i) => r.url + i}
              contentContainerStyle={styles.list}
              renderItem={({ item, index }) => (
                <View style={[styles.card, { borderColor: theme.border }]}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>
                    [{index + 1}] {item.title}
                  </Text>
                  {!!item.snippet && (
                    <Text
                      style={[styles.cardSnippet, { color: theme.textMuted }]}
                      numberOfLines={3}
                    >
                      {item.snippet}
                    </Text>
                  )}
                  <View style={styles.cardActions}>
                    <Pressable
                      style={[styles.action, { backgroundColor: theme.accentMuted }]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        onOpenUrl(item.url);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open result ${index + 1} in browser`}
                    >
                      <Text style={[styles.actionText, { color: theme.accent }]}>Open</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.action, { backgroundColor: theme.accentMuted }]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        Clipboard.setStringAsync(item.url);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy link for result ${index + 1}`}
                    >
                      <Text style={[styles.actionText, { color: theme.accent }]}>Copy link</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.action, { backgroundColor: theme.accentMuted }]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        onUseAsContext(item);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Use result ${index + 1} as context for next reply`}
                    >
                      <Text style={[styles.actionText, { color: theme.accent }]}>
                        Use as context
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            />
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, marginTop: 60, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: '700' },
  query: { fontSize: 12, marginTop: 2 },
  close: { fontSize: 15, fontWeight: '600' },
  status: { fontSize: 14, textAlign: 'center', marginTop: 32 },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: { borderWidth: 1, borderRadius: 12, padding: 12 },
  cardTitle: { fontSize: 14, fontWeight: '600' },
  cardSnippet: { fontSize: 12, marginTop: 4 },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  action: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  actionText: { fontSize: 12, fontWeight: '600' },
});

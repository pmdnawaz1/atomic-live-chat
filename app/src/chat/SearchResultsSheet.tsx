import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { SearchResult } from '../types';
import { useTheme } from '../theme';
import { Icon, IconButton, type IconName } from '../ui/Icon';
import { hostOf } from './chatLogic';

/**
 * User-facing search results ("here are the results, pick one" — docs/project-plan.md
 * §3). Opened from the "Search the web" action on a user message. Each result can be
 * opened in the in-app browser, link-copied, or fetched as grounding context
 * for the next reply.
 */
function ActionPill({
  icon,
  label,
  a11y,
  onPress,
}: {
  icon: IconName;
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.action,
        { borderColor: theme.border },
        pressed && { backgroundColor: theme.bgPressed },
      ]}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={a11y}
    >
      <Icon name={icon} size={15} />
      <Text style={[styles.actionText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export default function SearchResultsSheet({
  visible,
  query,
  results,
  loading,
  error,
  onRetry,
  onClose,
  onOpenUrl,
  onUseAsContext,
}: {
  visible: boolean;
  query: string;
  results: SearchResult[];
  loading: boolean;
  /** Search failure message — rendered instead of a misleading "No results". */
  error?: string | null;
  onRetry?: () => void;
  onClose: () => void;
  onOpenUrl: (url: string) => void;
  onUseAsContext: (result: SearchResult) => void;
}) {
  const theme = useTheme();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: theme.text }]}>Web results</Text>
              <Text style={[styles.query, { color: theme.textMuted }]} numberOfLines={2}>
                {query}
              </Text>
            </View>
            <IconButton name="close" size={24} label="Close search results" onPress={onClose} />
          </View>

          {loading ? (
            <Text style={[styles.status, { color: theme.textMuted }]}>Searching…</Text>
          ) : error && results.length === 0 ? (
            <View style={styles.errorWrap}>
              <Text style={[styles.status, { color: theme.danger }]}>{error}</Text>
              {onRetry && (
                <Pressable
                  onPress={onRetry}
                  style={({ pressed }) => [
                    styles.retryButton,
                    { borderColor: theme.border },
                    pressed && { backgroundColor: theme.bgPressed },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Retry web search"
                >
                  <Text style={[styles.retryText, { color: theme.text }]}>Retry</Text>
                </Pressable>
              )}
            </View>
          ) : results.length === 0 ? (
            <Text style={[styles.status, { color: theme.textMuted }]}>No results found.</Text>
          ) : (
            <FlatList
              data={results}
              keyExtractor={(r, i) => r.url + i}
              contentContainerStyle={styles.list}
              renderItem={({ item, index }) => (
                <View style={[styles.card, { backgroundColor: theme.bgInput }]}>
                  <Text style={[styles.cardHost, { color: theme.textMuted }]} numberOfLines={1}>
                    {index + 1} · {hostOf(item.url)}
                  </Text>
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>
                    {item.title}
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
                    <ActionPill
                      icon="open-outline"
                      label="Open"
                      a11y={`Open result ${index + 1} in browser`}
                      onPress={() => onOpenUrl(item.url)}
                    />
                    <ActionPill
                      icon="link-outline"
                      label="Copy link"
                      a11y={`Copy link for result ${index + 1}`}
                      onPress={() => void Clipboard.setStringAsync(item.url)}
                    />
                    <ActionPill
                      icon="add-circle-outline"
                      label="Use in chat"
                      a11y={`Use result ${index + 1} as context for next reply`}
                      onPress={() => onUseAsContext(item)}
                    />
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
  container: { flex: 1 },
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
  title: { fontSize: 18, fontWeight: '600' },
  query: { fontSize: 12, marginTop: 2 },
  status: { fontSize: 14, textAlign: 'center', marginTop: 32 },
  errorWrap: { alignItems: 'center', gap: 12, paddingHorizontal: 32 },
  retryButton: {
    paddingHorizontal: 20,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  retryText: { fontSize: 14, fontWeight: '600' },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: { borderRadius: 16, padding: 14 },
  cardHost: { fontSize: 12 },
  cardTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  cardSnippet: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionText: { fontSize: 13, fontWeight: '500' },
});

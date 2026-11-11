import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import ScreenHeader from '../ui/ScreenHeader';
import { ListGroup, ListRow } from '../ui/Sheet';
import { IconButton } from '../ui/Icon';
import { useTheme } from '../theme';
import { probe } from '../logging/probes';
import { useMemoryStore } from '../store/memoryStore';
import { getMemoryDb } from './singleton';
import { GraphStats, MemoryStats } from './store';

/**
 * What the app remembers: durable facts (view, edit, delete), pinned notes,
 * and store stats. Wrong extracted facts would otherwise repeat forever —
 * this screen is the correction path (docs/memory-pipeline.md "Bad memories").
 */
export default function MemoryScreen() {
  const theme = useTheme();
  const db = useMemo(() => getMemoryDb(), []);
  const [facts, setFacts] = useState(() => db?.listFacts() ?? []);
  const [factQuery, setFactQuery] = useState('');
  const visibleFacts = factQuery.trim() ? (db?.searchFacts(factQuery.trim()) ?? []) : facts;
  const [stats, setStats] = useState<MemoryStats | null>(() => db?.stats() ?? null);
  const [graphStats, setGraphStats] = useState<GraphStats | null>(() => db?.graphStats() ?? null);
  const [keyDraft, setKeyDraft] = useState('');
  const [valueDraft, setValueDraft] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const pinnedNotes = useMemoryStore((s) => s.pinnedNotes);
  const addNote = useMemoryStore((s) => s.addNote);
  const removeNote = useMemoryStore((s) => s.removeNote);
  const [noteDraft, setNoteDraft] = useState('');

  const refresh = () => {
    setFacts(db?.listFacts() ?? []);
    setStats(db?.stats() ?? null);
    setGraphStats(db?.graphStats() ?? null);
  };

  const saveFact = (key: string, value: string) => {
    if (!db || !key.trim() || !value.trim()) return;
    db.upsertFact(key.trim().toLowerCase(), value.trim());
    probe('memory.fact-save', true, key.trim().slice(0, 60));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    refresh();
  };

  const confirmDelete = (key: string) => {
    Alert.alert('Forget this?', `"${key}" will be removed from memory.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Forget',
        style: 'destructive',
        onPress: () => {
          probe('memory.fact-delete', true, key.slice(0, 60));
          db?.deleteFact(key);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          refresh();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScreenHeader title="Memory" />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {!db ? (
          <ListGroup
            title="On-device memory"
            footer="Facts and stats need a dev-client build with op-sqlite. Pinned notes below always work."
          >
            <ListRow
              icon="warning-outline"
              title="Memory database unavailable"
              subtitle="Running without the native SQLite module."
            />
          </ListGroup>
        ) : (
          <ListGroup
            title="Facts"
            footer="Durable things the app learned about you. They ride along with every reply — fix or remove anything wrong."
          >
            <View style={styles.fieldRow}>
              <TextInput
                style={[styles.field, { color: theme.text }]}
                value={factQuery}
                onChangeText={setFactQuery}
                placeholder="Search facts"
                placeholderTextColor={theme.textFaint}
                returnKeyType="search"
              />
            </View>
            {visibleFacts.map((f) =>
              editingKey === f.key ? (
                <View key={f.key} style={styles.fieldRow}>
                  <TextInput
                    style={[styles.field, { color: theme.text }]}
                    value={editValue}
                    onChangeText={setEditValue}
                    onSubmitEditing={() => {
                      saveFact(f.key, editValue);
                      setEditingKey(null);
                    }}
                    autoFocus
                    returnKeyType="done"
                  />
                  <IconButton
                    name="checkmark-circle"
                    size={26}
                    label="Save fact"
                    disabled={!editValue.trim()}
                    onPress={() => {
                      saveFact(f.key, editValue);
                      setEditingKey(null);
                    }}
                  />
                </View>
              ) : (
                <ListRow
                  key={f.key}
                  icon="bookmark-outline"
                  title={f.key}
                  subtitle={f.value}
                  onPress={() => {
                    setEditingKey(f.key);
                    setEditValue(f.value);
                  }}
                  right={
                    <IconButton
                      name="trash-outline"
                      size={18}
                      label={`Forget ${f.key}`}
                      color={theme.textMuted}
                      onPress={() => confirmDelete(f.key)}
                    />
                  }
                />
              )
            )}
            <View style={styles.fieldRow}>
              <TextInput
                style={[styles.field, styles.keyField, { color: theme.text }]}
                value={keyDraft}
                onChangeText={setKeyDraft}
                placeholder="key, e.g. diet"
                placeholderTextColor={theme.textFaint}
                autoCapitalize="none"
                returnKeyType="next"
              />
              <TextInput
                style={[styles.field, { color: theme.text }]}
                value={valueDraft}
                onChangeText={setValueDraft}
                onSubmitEditing={() => {
                  saveFact(keyDraft, valueDraft);
                  setKeyDraft('');
                  setValueDraft('');
                }}
                placeholder="value"
                placeholderTextColor={theme.textFaint}
                returnKeyType="done"
              />
              <IconButton
                name="arrow-up-circle"
                size={26}
                label="Save fact"
                disabled={!keyDraft.trim() || !valueDraft.trim()}
                onPress={() => {
                  saveFact(keyDraft, valueDraft);
                  setKeyDraft('');
                  setValueDraft('');
                }}
              />
            </View>
          </ListGroup>
        )}

        <ListGroup
          title="Pinned notes"
          footer="Ride along with every reply and survive compaction."
        >
          {pinnedNotes.map((note, i) => (
            <ListRow
              key={`${i}-${note}`}
              icon="pin-outline"
              title={note}
              right={
                <IconButton
                  name="trash-outline"
                  size={18}
                  label={`Remove memory note ${i + 1}`}
                  color={theme.textMuted}
                  onPress={() => removeNote(i)}
                />
              }
            />
          ))}
          <View style={styles.fieldRow}>
            <TextInput
              style={[styles.field, { color: theme.text }]}
              value={noteDraft}
              onChangeText={setNoteDraft}
              onSubmitEditing={() => {
                if (noteDraft.trim()) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  addNote(noteDraft);
                }
                setNoteDraft('');
              }}
              placeholder="Add a fact, e.g. I'm vegetarian"
              placeholderTextColor={theme.textFaint}
              autoCapitalize="sentences"
              returnKeyType="done"
            />
            <IconButton
              name="arrow-up-circle"
              size={26}
              label="Save"
              disabled={!noteDraft.trim()}
              onPress={() => {
                if (noteDraft.trim()) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  addNote(noteDraft);
                }
                setNoteDraft('');
              }}
            />
          </View>
        </ListGroup>

        {db && stats ? (
          <ListGroup
            title="Storage"
            footer={`${db.vecAvailable ? 'Vector index active.' : 'Keyword + scan fallback (no vec module).'} Everything stays on this phone.`}
          >
            <ListRow
              icon="chatbubbles-outline"
              title="Logged turns"
              value={String(stats.messages)}
            />
            <ListRow icon="bookmark-outline" title="Facts" value={String(stats.facts)} />
            <ListRow icon="shapes-outline" title="Memory chunks" value={String(stats.chunks)} />
            <ListRow
              icon="flash-outline"
              title="Cached embeddings"
              value={String(stats.embedCache)}
            />
            <ListRow
              icon="chatbox-outline"
              title="Cached replies"
              value={String(stats.semanticCache)}
            />
            <ListRow
              icon="git-network-outline"
              title="Graph entities"
              value={String(graphStats?.entities ?? 0)}
            />
            <ListRow
              icon="share-social-outline"
              title="Graph triplets"
              value={String(graphStats?.triplets ?? 0)}
            />
            <ListRow
              icon="globe-outline"
              title="Cached searches"
              value={String(stats.searchCache)}
              right={
                <IconButton
                  name="trash-outline"
                  size={18}
                  label="Clear caches"
                  color={theme.textMuted}
                  disabled={stats.searchCache + stats.embedCache + stats.semanticCache === 0}
                  onPress={() => {
                    Alert.alert(
                      'Clear caches?',
                      'Cached web results, embeddings and replies will be removed. Facts, memories and the graph stay.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Web cache',
                          onPress: () => {
                            db.clearSearchCache();
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            refresh();
                          },
                        },
                        {
                          text: 'All caches',
                          style: 'destructive',
                          onPress: () => {
                            db.clearSearchCache();
                            db.clearEmbedCache();
                            db.clearSemanticCache();
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            refresh();
                          },
                        },
                      ]
                    );
                  }}
                />
              }
            />
          </ListGroup>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4 },
  field: { flex: 1, fontSize: 16, minHeight: 52 },
  keyField: { flex: 0.7 },
});

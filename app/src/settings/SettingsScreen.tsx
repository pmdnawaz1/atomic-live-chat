import React, { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { PERSONAS } from '../personas';
import { SEARCH_PROVIDERS } from '../search';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { PersonaId, SearchProviderId } from '../types';
import { useTheme } from '../theme';
import AuthScreen from '../account/AuthScreen';
import { useSessionStore } from '../sync/sessionStore';
import { useSyncStore } from '../sync/syncEngine';
import { deleteAccountEverywhere } from '../sync/syncEngine';

export default function SettingsScreen() {
  const theme = useTheme();
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const setActivePersona = useSettingsStore((s) => s.setActivePersona);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const setSearchProvider = useSettingsStore((s) => s.setSearchProvider);
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const setApiKey = useSettingsStore((s) => s.setApiKey);

  const [keyDraft, setKeyDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');

  const pinnedNotes = useMemoryStore((s) => s.pinnedNotes);
  const addNote = useMemoryStore((s) => s.addNote);
  const removeNote = useMemoryStore((s) => s.removeNote);

  const provider = SEARCH_PROVIDERS[searchProviderId];

  const sessionUserId = useSessionStore((s) => s.userId);
  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const [deleting, setDeleting] = useState(false);

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your account and all synced chats, settings, and memory from the server. Chats on this phone stay. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete my account',
          style: 'destructive',
          onPress: () => {
            setDeleting(true);
            deleteAccountEverywhere()
              .then(() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              })
              .catch((err: unknown) => {
                Alert.alert(
                  'Delete failed',
                  err instanceof Error ? err.message : 'Could not delete the account.'
                );
              })
              .finally(() => setDeleting(false));
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <FlatList
        data={[1]}
        keyExtractor={() => 'settings'}
        renderItem={() => (
          <View>
            <Text style={[styles.header, { color: theme.text }]}>Settings</Text>

            <Text style={[styles.sectionTitle, { color: theme.text }]}>Account</Text>
            {sessionUserId && syncStatus !== 'signed-out' ? (
              <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                Sync status: {syncStatus}
                {lastSyncedAtMs
                  ? ` · last synced ${new Date(lastSyncedAtMs).toLocaleString()}`
                  : ''}
              </Text>
            ) : null}
            <AuthScreen />
            {sessionUserId ? (
              <Pressable
                style={[styles.deleteButton, { borderColor: theme.danger }]}
                disabled={deleting}
                onPress={confirmDeleteAccount}
                accessibilityRole="button"
                accessibilityLabel="Delete account and server data"
              >
                <Text style={[styles.deleteButtonText, { color: theme.danger }]}>
                  {deleting ? 'Deleting…' : 'Delete account and server data'}
                </Text>
              </Pressable>
            ) : null}

            <Text style={[styles.sectionTitle, { color: theme.text }]}>Persona</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
              Changes the assistant's system prompt and default model per use case.
            </Text>
            {Object.values(PERSONAS).map((persona) => {
              const isActive = persona.id === activePersonaId;
              return (
                <Pressable
                  key={persona.id}
                  style={[
                    styles.row,
                    { borderColor: theme.border },
                    isActive && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setActivePersona(persona.id as PersonaId);
                  }}
                >
                  <Text style={[styles.rowTitle, { color: theme.text }]}>
                    {persona.emoji} {persona.label}
                  </Text>
                  <Text style={[styles.rowDesc, { color: theme.textMuted }]}>
                    {persona.description}
                  </Text>
                </Pressable>
              );
            })}

            <Text style={[styles.sectionTitle, { color: theme.text }]}>Web search provider</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
              Every option here is called directly from your phone — none of it goes through our
              server. Only DuckDuckGo needs no key.
            </Text>
            {Object.values(SEARCH_PROVIDERS).map((p) => {
              const isActive = p.id === searchProviderId;
              return (
                <Pressable
                  key={p.id}
                  style={[
                    styles.row,
                    { borderColor: theme.border },
                    isActive && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSearchProvider(p.id as SearchProviderId);
                  }}
                >
                  <Text style={[styles.rowTitle, { color: theme.text }]}>{p.label}</Text>
                </Pressable>
              );
            })}

            {provider.requiresApiKey && (
              <View style={styles.keySection}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  {provider.label} API key
                </Text>
                <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
                  Stored only on this device. Sent straight to {provider.label.split(' ')[0]}, never
                  to us.
                </Text>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
                  placeholder={apiKeys[searchProviderId] ? '•••••••• (saved)' : 'Paste API key'}
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  value={keyDraft}
                  onChangeText={setKeyDraft}
                  onSubmitEditing={() => {
                    if (keyDraft.trim()) {
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      setApiKey(searchProviderId, keyDraft.trim());
                    }
                    setKeyDraft('');
                  }}
                />
              </View>
            )}

            <Text style={[styles.sectionTitle, { color: theme.text }]}>Memory</Text>
            <Text style={[styles.sectionHint, { color: theme.textMuted }]}>
              Pinned facts ride along with every new reply and survive trimming and compaction.
            </Text>
            {pinnedNotes.map((note, i) => (
              <View key={`${i}-${note}`} style={[styles.row, { borderColor: theme.border }]}>
                <Text style={[styles.rowDesc, { color: theme.text }]}>{note}</Text>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    removeNote(i);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove memory note ${i + 1}`}
                >
                  <Text style={[styles.removeText, { color: theme.danger }]}>Remove</Text>
                </Pressable>
              </View>
            ))}
            <TextInput
              style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
              placeholder="Pin a fact, e.g. My dog's name is Biscuit"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="sentences"
              autoCorrect
              value={noteDraft}
              onChangeText={setNoteDraft}
              onSubmitEditing={() => {
                if (noteDraft.trim()) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  addNote(noteDraft);
                }
                setNoteDraft('');
              }}
            />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  header: { fontSize: 22, fontWeight: '700', marginTop: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 18, marginBottom: 2 },
  sectionHint: { fontSize: 12, marginBottom: 8 },
  row: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowDesc: { fontSize: 12, marginTop: 2 },
  keySection: { marginBottom: 24 },
  deleteButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 12,
  },
  deleteButtonText: { fontSize: 14, fontWeight: '700' },
  removeText: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  input: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});

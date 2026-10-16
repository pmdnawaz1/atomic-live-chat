import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { PERSONAS } from '../personas';
import { getRecommendedModelForPersona } from '../models/catalog';
import { SEARCH_PROVIDERS } from '../search';
import { useSettingsStore } from '../store/settingsStore';
import { useMemoryStore } from '../store/memoryStore';
import { useChatStore } from '../store/chatStore';
import { PersonaId, SearchProviderId } from '../types';
import { useTheme } from '../theme';
import AuthScreen from '../account/AuthScreen';
import { useSessionStore } from '../sync/sessionStore';
import { useSyncStore, deleteAccountEverywhere, importFromLink, syncNow } from '../sync/syncEngine';
import ScreenHeader from '../ui/ScreenHeader';
import { ListGroup, ListRow } from '../ui/Sheet';
import { IconButton, type IconName } from '../ui/Icon';
import type { Appearance } from '../store/settingsStore';
import { applyBackup, BackupError, exportEverything, pickBackupFile } from '../backup';
import { PRIVACY_POLICY_URL } from '../config';
import { clearTurnTraces, getTurnTraces } from '../logging/traceLogger';
import TraceSheet from '../chat/TraceSheet';

import type { RootStackParamList } from '../navigation/RootNavigator';

const APPEARANCE_OPTIONS: { value: Appearance; label: string; icon: IconName }[] = [
  { value: 'system', label: 'System', icon: 'phone-portrait-outline' },
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
];

function Field({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  secure,
  autoCapitalize = 'none',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  placeholder: string;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences';
}) {
  const theme = useTheme();
  return (
    <View style={styles.fieldRow}>
      <TextInput
        style={[styles.field, { color: theme.text }]}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={theme.textFaint}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCapitalize !== 'none'}
        secureTextEntry={secure}
        returnKeyType="done"
      />
      <IconButton
        name="arrow-up-circle"
        size={26}
        label="Save"
        disabled={!value.trim()}
        onPress={onSubmit}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const setActivePersona = useSettingsStore((s) => s.setActivePersona);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const setSearchProvider = useSettingsStore((s) => s.setSearchProvider);
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const setActiveThread = useChatStore((s) => s.setActiveThread);
  const threadCount = useChatStore((s) => s.threads.length);
  const deleteAllThreads = useChatStore((s) => s.deleteAllThreads);
  const appearance = useSettingsStore((s) => s.appearance);
  const setAppearance = useSettingsStore((s) => s.setAppearance);

  const [keyDraft, setKeyDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [importDraft, setImportDraft] = useState('');

  const pinnedNotes = useMemoryStore((s) => s.pinnedNotes);
  const addNote = useMemoryStore((s) => s.addNote);
  const removeNote = useMemoryStore((s) => s.removeNote);

  const provider = SEARCH_PROVIDERS[searchProviderId];

  const sessionUserId = useSessionStore((s) => s.userId);
  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const [deleting, setDeleting] = useState(false);
  const [traceVisible, setTraceVisible] = useState(false);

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

  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);

  const saveBackup = async () => {
    setBackupBusy('export');
    try {
      const { result, chats } = await exportEverything();
      if (result === 'saved') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(
          'Backup saved',
          `${chats} chat${chats === 1 ? '' : 's'}, your memory and preferences were saved to the folder you picked.`
        );
      }
    } catch (e) {
      Alert.alert('Backup failed', (e as Error).message);
    } finally {
      setBackupBusy(null);
    }
  };

  const loadBackup = async () => {
    setBackupBusy('import');
    try {
      const parsed = await pickBackupFile();
      if (!parsed) return;
      const n = parsed.backup.threads.length;
      Alert.alert(
        'Load this backup?',
        `${n} chat${n === 1 ? '' : 's'}${parsed.backup.exportedAt ? ` saved ${new Date(parsed.backup.exportedAt).toLocaleDateString()}` : ''}. Chats already on this phone are kept; newer copies replace older ones.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Load',
            onPress: () => {
              const r = applyBackup(parsed);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              const parts = [
                `${r.added} added`,
                `${r.updated} updated`,
                r.unchanged ? `${r.unchanged} already up to date` : '',
                r.memoryAdded ? `${r.memoryAdded} memory notes added` : '',
                r.skipped ? `${r.skipped} damaged chats skipped` : '',
              ].filter(Boolean);
              Alert.alert('Backup loaded', parts.join(' · '));
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert(
        "Couldn't load backup",
        e instanceof BackupError ? e.message : (e as Error).message
      );
    } finally {
      setBackupBusy(null);
    }
  };

  const confirmDeleteAllChats = () => {
    Alert.alert(
      'Delete all chats?',
      `This removes all ${threadCount} chats from this phone${sessionUserId ? ' and your synced devices' : ''}. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete all',
          style: 'destructive',
          onPress: () => {
            deleteAllThreads();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  };

  const importLink = () => {
    const link = importDraft.trim();
    if (!link) return;
    importFromLink(link)
      .then((newId) => {
        setImportDraft('');
        setActiveThread(newId);
        void syncNow();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        navigation.navigate('Chat');
      })
      .catch((err: unknown) => {
        Alert.alert(
          'Import failed',
          err instanceof Error ? err.message : 'Could not import from that link.'
        );
      });
  };

  const syncSubtitle =
    sessionUserId && syncStatus !== 'signed-out'
      ? `Sync: ${syncStatus}${lastSyncedAtMs ? ` · ${new Date(lastSyncedAtMs).toLocaleString()}` : ''}`
      : undefined;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScreenHeader title="Settings" />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <ListGroup
          title="Account"
          footer={
            sessionUserId
              ? undefined
              : 'Optional. Sign in to sync chats, settings and memory between devices. Everything works offline and signed out.'
          }
        >
          <AuthScreen syncSubtitle={syncSubtitle} />
        </ListGroup>

        <ListGroup
          title="Default persona"
          footer="Used for new chats. You can switch persona per chat from the chat header."
        >
          {Object.values(PERSONAS).map((persona) => (
            <ListRow
              key={persona.id}
              icon={persona.icon}
              title={persona.label}
              subtitle={`${persona.description} Best with ${getRecommendedModelForPersona(persona.id).label}.`}
              selected={persona.id === activePersonaId}
              onPress={() => setActivePersona(persona.id as PersonaId)}
            />
          ))}
        </ListGroup>

        <ListGroup
          title="Web search"
          footer="Searches go straight from your phone to the provider — never through our server."
        >
          {Object.values(SEARCH_PROVIDERS).map((p) => (
            <ListRow
              key={p.id}
              icon="globe-outline"
              title={p.label}
              selected={p.id === searchProviderId}
              onPress={() => setSearchProvider(p.id as SearchProviderId)}
            />
          ))}
          {provider.requiresApiKey ? (
            <Field
              value={keyDraft}
              onChangeText={setKeyDraft}
              placeholder={
                apiKeys[searchProviderId]
                  ? `${provider.label.split(' ')[0]} key saved — paste to replace`
                  : `Paste your ${provider.label.split(' ')[0]} API key`
              }
              secure
              onSubmit={() => {
                if (keyDraft.trim()) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  setApiKey(searchProviderId, keyDraft.trim());
                }
                setKeyDraft('');
              }}
            />
          ) : null}
        </ListGroup>

        <ListGroup
          title="Memory"
          footer="Pinned facts ride along with every reply and survive compaction."
        >
          {pinnedNotes.map((note, i) => (
            <ListRow
              key={`${i}-${note}`}
              icon="bookmark-outline"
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
          <Field
            value={noteDraft}
            onChangeText={setNoteDraft}
            placeholder="Add a fact, e.g. I'm vegetarian"
            autoCapitalize="sentences"
            onSubmit={() => {
              if (noteDraft.trim()) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                addNote(noteDraft);
              }
              setNoteDraft('');
            }}
          />
        </ListGroup>

        {sessionUserId ? (
          <ListGroup title="Shared chats" footer="Paste a share link to import a read-only copy.">
            <Field
              value={importDraft}
              onChangeText={setImportDraft}
              placeholder="Paste share link"
              onSubmit={importLink}
            />
          </ListGroup>
        ) : null}

        <ListGroup
          title="Diagnostics & Traces"
          footer="Execution traces log step-by-step pipeline timing, search grounding, token budgets, and memory recall for every turn."
        >
          <ListRow
            icon="analytics-outline"
            title="Pipeline execution traces"
            subtitle={`${getTurnTraces().length} turn trace(s) recorded`}
            chevron
            onPress={() => setTraceVisible(true)}
          />
          {getTurnTraces().length > 0 ? (
            <ListRow
              icon="trash-outline"
              title="Clear execution traces"
              destructive
              onPress={() => {
                clearTurnTraces();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }}
            />
          ) : null}
        </ListGroup>

        <ListGroup title="Appearance">
          {APPEARANCE_OPTIONS.map((o) => (
            <ListRow
              key={o.value}
              icon={o.icon}
              title={o.label}
              selected={appearance === o.value}
              onPress={() => setAppearance(o.value)}
            />
          ))}
        </ListGroup>

        <ListGroup title="App">
          <ListRow
            icon="bookmark-outline"
            title="Memory"
            chevron
            onPress={() => navigation.navigate('Memory')}
          />
          <ListRow
            icon="hardware-chip-outline"
            title="Models"
            chevron
            onPress={() => navigation.navigate('Models')}
          />
          <ListRow
            icon="globe-outline"
            title="Browser"
            chevron
            onPress={() => navigation.navigate('Browser')}
          />
          <ListRow
            icon="shield-checkmark-outline"
            title="Privacy policy"
            chevron
            onPress={() => navigation.navigate('Browser', { url: PRIVACY_POLICY_URL })}
          />
        </ListGroup>

        <ListGroup
          title="Backup"
          footer="A single file with all your chats, pinned memory and preferences. Save it anywhere — Downloads, a USB drive, your own cloud — and load it on any phone. API keys are never included."
        >
          <ListRow
            icon="download-outline"
            title={backupBusy === 'export' ? 'Saving…' : 'Save everything to device'}
            disabled={backupBusy !== null}
            onPress={() => void saveBackup()}
          />
          <ListRow
            icon="folder-open-outline"
            title={backupBusy === 'import' ? 'Loading…' : 'Load from device'}
            disabled={backupBusy !== null}
            onPress={() => void loadBackup()}
          />
        </ListGroup>

        <ListGroup
          title="Data"
          footer={`${threadCount} chat${threadCount === 1 ? '' : 's'} on this phone.${sessionUserId ? ' Deleting also removes them from your synced devices.' : ''}`}
        >
          <ListRow
            icon="trash-bin-outline"
            title="Delete all chats"
            destructive
            disabled={threadCount === 0}
            onPress={confirmDeleteAllChats}
          />
        </ListGroup>

        {sessionUserId ? (
          <ListGroup>
            <ListRow
              icon="trash-outline"
              title={deleting ? 'Deleting…' : 'Delete account'}
              destructive
              disabled={deleting}
              onPress={confirmDeleteAccount}
            />
          </ListGroup>
        ) : null}
      </ScrollView>
      <TraceSheet
        visible={traceVisible}
        allTraces={getTurnTraces()}
        onClose={() => setTraceVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4 },
  field: { flex: 1, fontSize: 16, minHeight: 52 },
});

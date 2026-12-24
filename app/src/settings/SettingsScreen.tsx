import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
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
import {
  useSyncStore,
  deleteAccountEverywhere,
  importFromLink,
  listShareLinks,
  revokeShareLink,
  syncNow,
} from '../sync/syncEngine';
import type { ShareListItem } from '../sync/api';
import ScreenHeader from '../ui/ScreenHeader';
import { ListGroup, ListRow } from '../ui/Sheet';
import { IconButton, type IconName } from '../ui/Icon';
import type { Appearance } from '../store/settingsStore';
import { applyBackup, BackupError, exportEverything, pickBackupFile } from '../backup';
import {
  CONTACT_EMAIL,
  isContactConfigured,
  isPrivacyPolicyConfigured,
  PRIVACY_POLICY_URL,
  WEBSITE_URL,
} from '../config';
import { clearTurnTraces } from '../logging/traceLogger';
import { probe, probeFail } from '../logging/probes';
import { useTurnTraces } from '../logging/useTurnTraces';
import { isDevToolsEnabled } from '../dev';
import {
  backupResultAlert,
  getKeyDraft,
  resolveFieldLabel,
  setKeyDraft,
  type KeyDrafts,
} from './settingsLogic';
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
  label,
  secure,
  autoCapitalize = 'none',
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit: () => void;
  placeholder: string;
  /** Screen-reader label; defaults to the placeholder. */
  label?: string;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences';
}) {
  const theme = useTheme();
  const [hidden, setHidden] = useState(true);
  const accessibilityLabel = resolveFieldLabel(label, placeholder);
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
        secureTextEntry={secure && hidden}
        returnKeyType="done"
        accessibilityLabel={accessibilityLabel}
      />
      {secure ? (
        <IconButton
          name={hidden ? 'eye-outline' : 'eye-off-outline'}
          size={20}
          label={hidden ? `Show ${accessibilityLabel}` : `Hide ${accessibilityLabel}`}
          color={theme.textMuted}
          onPress={() => setHidden((h) => !h)}
        />
      ) : null}
      <IconButton
        name="arrow-up-circle"
        size={26}
        label={`Save ${accessibilityLabel}`}
        disabled={!value.trim()}
        onPress={onSubmit}
      />
    </View>
  );
}

export default function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Settings'>>();
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const setActivePersona = useSettingsStore((s) => s.setActivePersona);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const setSearchProvider = useSettingsStore((s) => s.setSearchProvider);
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const setApiKey = useSettingsStore((s) => s.setApiKey);
  const clearApiKey = useSettingsStore((s) => s.clearApiKey);
  const setActiveThread = useChatStore((s) => s.setActiveThread);
  const threadCount = useChatStore((s) => s.threads.length);
  const deleteAllThreads = useChatStore((s) => s.deleteAllThreads);
  const appearance = useSettingsStore((s) => s.appearance);
  const setAppearance = useSettingsStore((s) => s.setAppearance);

  // Per-provider drafts: a key typed for one provider is never carried over
  // to (or saved onto) another after a provider switch.
  const [keyDrafts, setKeyDrafts] = useState<KeyDrafts>({});
  const [noteDraft, setNoteDraft] = useState('');
  const [importDraft, setImportDraft] = useState('');
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null);
  const [noteEditDraft, setNoteEditDraft] = useState('');

  const pinnedNotes = useMemoryStore((s) => s.pinnedNotes);
  const addNote = useMemoryStore((s) => s.addNote);
  const updateNote = useMemoryStore((s) => s.updateNote);
  const removeNote = useMemoryStore((s) => s.removeNote);

  const traces = useTurnTraces();

  const provider = SEARCH_PROVIDERS[searchProviderId];
  const keyDraft = getKeyDraft(keyDrafts, searchProviderId);
  const providerShortName = provider.label.split(' ')[0];
  const savedKey = provider.requiresApiKey ? apiKeys[searchProviderId] : undefined;

  const sessionUserId = useSessionStore((s) => s.userId);
  const serverBaseUrl = useSessionStore((s) => s.baseUrl);
  const syncStatus = useSyncStore((s) => s.status);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const [deleting, setDeleting] = useState(false);
  const [traceVisible, setTraceVisible] = useState(false);
  const [sharesResult, setSharesResult] = useState<{
    user: string | null;
    items: ShareListItem[];
  } | null>(null);

  useEffect(() => {
    if (!sessionUserId) return;
    let cancelled = false;
    listShareLinks()
      .then((items) => {
        if (!cancelled) setSharesResult({ user: sessionUserId, items });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [sessionUserId]);

  // The list is keyed by the user it was fetched for, so sign-out (or a user
  // switch) reads as empty/loading until its own fetch answers — the effect
  // above only setStates from async callbacks.
  const shares = sharesResult?.user === sessionUserId ? sharesResult.items : [];
  const sharesLoading = sessionUserId !== null && sharesResult?.user !== sessionUserId;

  const confirmRevokeShare = (token: string) => {
    Alert.alert('Revoke this link?', 'Anyone with the link will stop being able to open it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Revoke link',
        style: 'destructive',
        onPress: () => {
          revokeShareLink(token)
            .then(() => {
              setSharesResult((prev) =>
                prev && prev.user === sessionUserId
                  ? { user: prev.user, items: prev.items.filter((s) => s.token !== token) }
                  : prev
              );
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            })
            .catch((err: unknown) => {
              Alert.alert(
                'Revoke failed',
                err instanceof Error ? err.message : 'Could not revoke the link.'
              );
            });
        },
      },
    ]);
  };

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
      probe('backup.export', true, `${chats} chats`);
      const alert = backupResultAlert(result, chats);
      if (alert) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert(alert.title, alert.body);
      }
    } catch (e) {
      probeFail('backup.export', e);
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
              probe('backup.import', true, `${r.added} added/${r.updated} updated`);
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
      probeFail('backup.import', e);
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
            probe('chat.delete-all');
            deleteAllThreads();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  };

  const importLink = (link?: string) => {
    const trimmed = (link ?? importDraft).trim();
    if (!trimmed) return;
    importFromLink(trimmed)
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

  // Deep link (`personalsmartai://settings?importUrl=…`): prefill the import
  // field and run the import once. Resolve is public, so this stays ungated
  // on sign-in — same as the manual field.
  const deepLinkImport = route.params?.importUrl;
  const deepLinkHandled = useRef<string | null>(null);
  useEffect(() => {
    if (!deepLinkImport || deepLinkHandled.current === deepLinkImport) return;
    deepLinkHandled.current = deepLinkImport;
    setImportDraft(deepLinkImport);
    importLink(deepLinkImport);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkImport]);

  const submitKeyDraft = () => {
    if (!keyDraft.trim()) return;
    try {
      setApiKey(searchProviderId, keyDraft.trim());
      probe('settings.key-save', true, searchProviderId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Alert.alert(
        'Could not save key',
        err instanceof Error ? err.message : 'The key could not be saved on this device.'
      );
      return;
    }
    setKeyDrafts((drafts) => setKeyDraft(drafts, searchProviderId, ''));
  };

  const confirmClearApiKey = () => {
    Alert.alert(
      `Remove ${providerShortName} key?`,
      'Web search will fall back to keyless results.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove key',
          style: 'destructive',
          onPress: () => {
            clearApiKey(searchProviderId);
            probe('settings.key-clear', true, searchProviderId);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          },
        },
      ]
    );
  };

  const submitNoteEdit = () => {
    if (editingNoteIndex === null) return;
    if (noteEditDraft.trim()) {
      updateNote(editingNoteIndex, noteEditDraft);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    // An emptied field cancels the edit; delete stays on the trash button.
    setEditingNoteIndex(null);
    setNoteEditDraft('');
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
              onPress={() => {
                probe('settings.provider-change', true, p.id);
                setSearchProvider(p.id as SearchProviderId);
              }}
            />
          ))}
          {provider.requiresApiKey ? (
            <Field
              value={keyDraft}
              onChangeText={(text) =>
                setKeyDrafts((drafts) => setKeyDraft(drafts, searchProviderId, text))
              }
              placeholder={
                savedKey
                  ? `${providerShortName} key saved — paste to replace`
                  : `Paste your ${providerShortName} API key`
              }
              label={`${providerShortName} API key`}
              secure
              onSubmit={submitKeyDraft}
            />
          ) : null}
          {savedKey ? (
            <ListRow
              icon="trash-outline"
              title={`Remove ${providerShortName} key`}
              destructive
              onPress={confirmClearApiKey}
            />
          ) : null}
        </ListGroup>

        <ListGroup
          title="Memory"
          footer="Pinned facts ride along with every reply and survive compaction."
        >
          {pinnedNotes.map((note, i) =>
            editingNoteIndex === i ? (
              <Field
                key={`editing-${i}`}
                value={noteEditDraft}
                onChangeText={setNoteEditDraft}
                placeholder="Edit memory note"
                label={`Edit memory note ${i + 1}`}
                autoCapitalize="sentences"
                onSubmit={submitNoteEdit}
              />
            ) : (
              <ListRow
                key={`${i}-${note}`}
                icon="bookmark-outline"
                title={note}
                onPress={() => {
                  setEditingNoteIndex(i);
                  setNoteEditDraft(note);
                }}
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
            )
          )}
          <Field
            value={noteDraft}
            onChangeText={setNoteDraft}
            placeholder="Add a fact, e.g. I'm vegetarian"
            label="Add a memory note"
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

        <ListGroup
          title="Shared chats"
          footer={
            sessionUserId
              ? 'Paste a share link to import a read-only copy. Links you created are listed below — tap one to copy it again.'
              : 'Paste a share link to import a read-only copy. Sign in to see and revoke the links you created.'
          }
        >
          <Field
            value={importDraft}
            onChangeText={setImportDraft}
            placeholder="Paste share link"
            label="Share link to import"
            onSubmit={() => importLink()}
          />
          {sessionUserId
            ? shares.map((share) => (
                <ListRow
                  key={share.token}
                  icon="link-outline"
                  title={`Share link · ${new Date(share.createdAt).toLocaleDateString()}`}
                  subtitle={`${serverBaseUrl}${share.url}`}
                  onPress={() => {
                    Clipboard.setStringAsync(`${serverBaseUrl}${share.url}`).catch(() => undefined);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  }}
                  right={
                    <IconButton
                      name="trash-outline"
                      size={18}
                      label="Revoke share link"
                      color={theme.danger}
                      onPress={() => confirmRevokeShare(share.token)}
                    />
                  }
                />
              ))
            : null}
          {sessionUserId && shares.length === 0 ? (
            <ListRow
              icon="link-outline"
              title={sharesLoading ? 'Loading links…' : 'No share links yet'}
              disabled
            />
          ) : null}
        </ListGroup>

        <ListGroup
          title="Diagnostics & Traces"
          footer="Execution traces log step-by-step pipeline timing, search grounding, token budgets, and memory recall for every turn."
        >
          <ListRow
            icon="analytics-outline"
            title="Pipeline execution traces"
            subtitle={`${traces.length} turn trace(s) recorded`}
            chevron
            onPress={() => setTraceVisible(true)}
          />
          {traces.length > 0 ? (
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
          {isDevToolsEnabled() ? (
            <ListRow
              icon="flask-outline"
              title="Quality Lab (debug)"
              subtitle="Grade the answers on this phone and see which file to fix"
              chevron
              onPress={() => navigation.navigate('QualityLab')}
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
              onPress={() => {
                probe('settings.appearance', true, o.value);
                setAppearance(o.value);
              }}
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
          {WEBSITE_URL ? (
            <ListRow
              icon="open-outline"
              title="Website"
              chevron
              onPress={() => navigation.navigate('Browser', { url: WEBSITE_URL })}
            />
          ) : null}
          {isPrivacyPolicyConfigured() ? (
            <ListRow
              icon="shield-checkmark-outline"
              title="Privacy policy"
              chevron
              onPress={() => navigation.navigate('Browser', { url: PRIVACY_POLICY_URL })}
            />
          ) : null}
          {isContactConfigured() ? (
            <ListRow
              icon="mail-outline"
              title="Send feedback"
              chevron
              onPress={() =>
                Linking.openURL(
                  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('App feedback')}`
                ).catch(() => Alert.alert('No mail app', `Email us at ${CONTACT_EMAIL} instead.`))
              }
            />
          ) : null}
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
        allTraces={traces}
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

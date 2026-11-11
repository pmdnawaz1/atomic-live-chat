import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { MODEL_CATALOG, CatalogModel } from './catalog';
import { isLlamaRnAvailable } from '../llm/llamaEngine';
import { isModelLoaded } from '../llm/loadedModels';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';
import ScreenHeader from '../ui/ScreenHeader';
import { ListGroup, ListRow } from '../ui/Sheet';
import { Icon, IconButton } from '../ui/Icon';
import { probe, probeFail } from '../logging/probes';
import { deleteModelFiles, formatBytes, getDiskSpace, type DiskSpace } from './storage';
import { cancelModelDownload, downloadBlocksDelete, useDownloadStore } from './downloadStore';
import { deleteGgufFile, importGgufFile, migrateCachedCustomModels } from './gguf';

function StorageMeter() {
  const theme = useTheme();
  const [disk, setDisk] = useState<DiskSpace | null>(null);
  // Re-read after a model's weights are deleted (or a download finishes),
  // and when custom GGUF files are added or removed.
  const downloadedCount = useSettingsStore((s) => s.downloadedModelIds.length);
  const customCount = useSettingsStore((s) => s.customModels.length);

  useEffect(() => {
    void getDiskSpace().then(setDisk);
  }, [downloadedCount, customCount]);

  // Hidden when the file-system module can't report storage — the picker
  // below still works, we just can't show the meter.
  if (!disk) return null;

  const usedFraction = disk.totalBytes > 0 ? Math.min(1, 1 - disk.freeBytes / disk.totalBytes) : 0;

  return (
    <View style={styles.storage}>
      <View style={styles.storageRow}>
        <Text style={[styles.storageTitle, { color: theme.text }]}>Storage</Text>
        <Text style={[styles.storageText, { color: theme.textMuted }]}>
          {formatBytes(disk.freeBytes)} free
          {disk.totalBytes > 0 ? ` of ${formatBytes(disk.totalBytes)}` : ''}
        </Text>
      </View>
      {disk.totalBytes > 0 && (
        <View style={[styles.meter, { backgroundColor: theme.bgPressed }]}>
          <View
            style={[
              styles.meterFill,
              { width: `${usedFraction * 100}%`, backgroundColor: theme.text },
            ]}
          />
        </View>
      )}
    </View>
  );
}

function ModelRow({ item }: { item: CatalogModel }) {
  const theme = useTheme();
  const activeModelId = useSettingsStore((s) => s.activeModelId);
  const setActiveModel = useSettingsStore((s) => s.setActiveModel);
  const downloaded = useSettingsStore((s) => s.downloadedModelIds.includes(item.id));
  const forgetDownloadedModel = useSettingsStore((s) => s.forgetDownloadedModel);
  const progress = useDownloadStore((s) => s.progress[item.id]);
  const paused = useDownloadStore((s) => s.paused[item.id] ?? false);
  const setPaused = useDownloadStore((s) => s.setPaused);
  const [deleting, setDeleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const isActive = item.id === activeModelId;
  const downloading = !downloaded && progress !== undefined && progress < 1;

  const handleCancel = () => {
    Alert.alert('Cancel download?', `The partly downloaded ${item.label} will be removed.`, [
      { text: 'Keep downloading', style: 'cancel' },
      {
        text: 'Cancel download',
        style: 'destructive',
        onPress: () => {
          setCancelling(true);
          void cancelModelDownload(item.id, item.config)
            .catch(() => undefined)
            .finally(() => setCancelling(false));
        },
      },
    ]);
  };

  const handleDelete = () => {
    // Never delete weights from under a live runner or a live transfer.
    if (isModelLoaded(item.id)) {
      Alert.alert(
        `${item.label} is in use`,
        'It is loaded in an active chat. Switch that chat to another model (or close it) before deleting its weights.'
      );
      return;
    }
    if (downloadBlocksDelete(progress, downloaded)) {
      Alert.alert(
        'Download in progress',
        `Cancel the ${item.label} download first — deleting now would yank files from under the transfer.`
      );
      return;
    }
    Alert.alert(
      `Delete ${item.label}?`,
      'Removes the downloaded weights from this device to free space. You can re-download later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeleting(true);
              try {
                await deleteModelFiles(item.config);
                forgetDownloadedModel(item.id);
                probe('models.weights-delete', true, item.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch (e) {
                probeFail('models.weights-delete', e);
                Alert.alert('Delete failed', (e as Error).message);
              } finally {
                setDeleting(false);
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.model, pressed && { backgroundColor: theme.bgPressed }]}
      onPress={() => {
        Haptics.selectionAsync();
        probe('models.activate', true, item.id);
        setActiveModel(item.id);
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={`${item.label}. ${item.role}${isActive ? '. Default model' : ''}`}
    >
      <View style={[styles.modelIcon, { backgroundColor: theme.bgPressed }]}>
        <Icon name="hardware-chip-outline" size={20} />
      </View>
      <View style={styles.modelText}>
        <View style={styles.modelTitleRow}>
          <Text style={[styles.modelTitle, { color: theme.text }]}>{item.label}</Text>
          {downloaded && (
            <View style={[styles.badge, { backgroundColor: theme.bgPressed }]}>
              <Icon name="checkmark-circle" size={12} color={theme.textMuted} />
              <Text style={[styles.badgeText, { color: theme.textMuted }]}>On device</Text>
            </View>
          )}
        </View>
        <Text style={[styles.modelRole, { color: theme.text }]}>{item.role}</Text>
        <Text style={[styles.modelMeta, { color: theme.textMuted }]}>
          {item.params} · {item.maker} · {item.license} · {item.recommendedRamGb}GB+ RAM
        </Text>
        {downloading && (
          <View style={styles.fetchRow}>
            <View style={[styles.fetchTrack, { backgroundColor: theme.bgPressed }]}>
              <View
                style={[
                  styles.fetchFill,
                  { width: `${Math.round((progress ?? 0) * 100)}%`, backgroundColor: theme.text },
                ]}
              />
            </View>
            <Text style={[styles.fetchPct, { color: theme.textMuted }]}>
              {paused ? 'Paused' : `${Math.round((progress ?? 0) * 100)}%`}
            </Text>
            <IconButton
              name={paused ? 'play' : 'pause'}
              size={16}
              label={paused ? `Resume ${item.label} download` : `Pause ${item.label} download`}
              onPress={() => setPaused(item.id, !paused)}
            />
            <IconButton
              name="close"
              size={16}
              label={`Cancel ${item.label} download`}
              color={theme.danger}
              disabled={cancelling}
              onPress={handleCancel}
            />
          </View>
        )}
        {downloaded && (
          <Pressable
            onPress={handleDelete}
            disabled={deleting}
            hitSlop={6}
            style={styles.deleteLink}
            accessibilityRole="button"
            accessibilityLabel={`Delete downloaded ${item.label} weights`}
          >
            <Icon name="trash-outline" size={14} color={theme.danger} />
            <Text style={[styles.deleteText, { color: theme.danger }]}>
              {deleting ? 'Deleting…' : 'Delete weights'}
            </Text>
          </Pressable>
        )}
      </View>
      {isActive && <Icon name="checkmark" size={20} />}
    </Pressable>
  );
}

export default function ModelsScreen() {
  const theme = useTheme();
  const customModels = useSettingsStore((s) => s.customModels);
  const addCustomModel = useSettingsStore((s) => s.addCustomModel);
  const removeCustomModel = useSettingsStore((s) => s.removeCustomModel);
  const updateCustomModelUri = useSettingsStore((s) => s.updateCustomModelUri);

  // Moves pre-existing cache-registered GGUF files into persistent storage.
  // Runs on every mount until nothing remains; evicted files are reported.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const refs = useSettingsStore.getState().customModels.map((m) => ({ id: m.id, uri: m.uri }));
      if (refs.length === 0) return;
      const { moved, missing } = await migrateCachedCustomModels(refs);
      if (cancelled) return;
      for (const m of moved) updateCustomModelUri(m.id, m.uri);
      if (missing.length > 0) {
        const state = useSettingsStore.getState();
        const names = missing.map(
          (m) => state.customModels.find((c) => c.id === m.id)?.label ?? m.uri
        );
        Alert.alert(
          'Custom model files missing',
          `The OS cleared its cache, removing ${names.length === 1 ? 'this file' : 'these files'}. Re-import to use ${names.length === 1 ? 'it' : 'them'} again:\n${names.join('\n')}`
        );
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [updateCustomModelUri]);

  const pickGguf = async () => {
    try {
      const res = (await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      })) as unknown as {
        canceled?: boolean;
        assets?: { uri?: unknown; name?: unknown; size?: unknown }[];
      };
      if (!res || res.canceled || !res.assets?.length) return;
      const asset = res.assets[0]!;
      const uri = typeof asset.uri === 'string' ? asset.uri : '';
      const name = typeof asset.name === 'string' && asset.name ? asset.name : 'model.gguf';
      if (!uri) {
        Alert.alert('Could not read that file', 'The picker returned no usable file URI.');
        return;
      }
      // The picker's cache copy can be evicted by the OS, so imports are
      // copied into persistent app storage before being registered.
      const doImport = async () => {
        try {
          const finalUri = await importGgufFile(uri, name);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          addCustomModel({ label: name.replace(/\.gguf$/i, ''), uri: finalUri });
        } catch (e) {
          Alert.alert('Could not import that file', (e as Error).message);
        }
      };
      if (!/\.gguf$/i.test(name)) {
        Alert.alert(
          'Not a .gguf file?',
          `"${name}" doesn't end in .gguf. Only llama.rn-compatible GGUF weights work here.`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Add anyway', onPress: () => void doImport() },
          ]
        );
        return;
      }
      await doImport();
    } catch (e) {
      Alert.alert('Could not open the file picker', (e as Error).message);
    }
  };

  const handleRemoveCustom = (id: string, uri: string, label: string) => {
    Alert.alert(`Remove ${label}?`, 'Also deletes the imported weights from this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void deleteGgufFile(uri).finally(() => removeCustomModel(id));
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScreenHeader title="Models" />
      <ScrollView contentContainerStyle={styles.content}>
        <ListGroup
          title="Built-in"
          footer="Tap to make a model the default for new chats. Weights download on first use and never leave this phone."
        >
          {MODEL_CATALOG.map((m) => (
            <ModelRow key={m.id} item={m} />
          ))}
        </ListGroup>

        <ListGroup>
          <StorageMeter />
        </ListGroup>

        <ListGroup
          title="Custom GGUF"
          footer={
            isLlamaRnAvailable()
              ? 'Runs through the llama.rn engine.'
              : 'llama.rn is not in this build yet — registered files are saved for when it is.'
          }
        >
          {customModels.map((m) => (
            <ListRow
              key={m.id}
              icon="document-outline"
              title={m.label}
              subtitle={m.uri}
              right={
                <IconButton
                  name="trash-outline"
                  size={18}
                  label={`Remove custom model ${m.label}`}
                  color={theme.textMuted}
                  onPress={() => handleRemoveCustom(m.id, m.uri, m.label)}
                />
              }
            />
          ))}
          <ListRow icon="add" title="Add .gguf file" onPress={() => void pickGguf()} />
        </ListGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48 },
  storage: { padding: 14, gap: 10 },
  storageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  storageTitle: { fontSize: 16 },
  storageText: { fontSize: 14 },
  meter: { height: 4, borderRadius: 2, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 2 },
  model: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14 },
  modelIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelText: { flex: 1 },
  modelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  modelTitle: { fontSize: 16, fontWeight: '600' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '600' },
  modelRole: { fontSize: 14, marginTop: 3, lineHeight: 19 },
  modelMeta: { fontSize: 12, marginTop: 4 },
  fetchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  fetchTrack: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fetchFill: { height: '100%', borderRadius: 2 },
  fetchPct: { fontSize: 12, minWidth: 36, textAlign: 'right' },
  deleteLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  deleteText: { fontSize: 13, fontWeight: '500' },
});

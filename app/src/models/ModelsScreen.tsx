import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { MODEL_CATALOG, CatalogModel } from './catalog';
import { isLlamaRnAvailable } from '../llm/llamaEngine';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';
import ScreenHeader from '../ui/ScreenHeader';
import { ListGroup, ListRow } from '../ui/Sheet';
import { Icon, IconButton } from '../ui/Icon';
import { deleteModelFiles, formatBytes, getDiskSpace, type DiskSpace } from './storage';

function StorageMeter() {
  const theme = useTheme();
  const [disk, setDisk] = useState<DiskSpace | null>(null);
  // Re-read after a model's weights are deleted (or a download finishes).
  const downloadedCount = useSettingsStore((s) => s.downloadedModelIds.length);

  useEffect(() => {
    void getDiskSpace().then(setDisk);
  }, [downloadedCount]);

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
  const [deleting, setDeleting] = useState(false);

  const isActive = item.id === activeModelId;

  const handleDelete = () => {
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
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch (e) {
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
      const register = () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        addCustomModel({ label: name.replace(/\.gguf$/i, ''), uri });
      };
      if (!/\.gguf$/i.test(name)) {
        Alert.alert(
          'Not a .gguf file?',
          `"${name}" doesn't end in .gguf. Only llama.rn-compatible GGUF weights work here.`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Add anyway', onPress: register },
          ]
        );
        return;
      }
      register();
    } catch (e) {
      Alert.alert('Could not open the file picker', (e as Error).message);
    }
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
                  onPress={() => removeCustomModel(m.id)}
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
  deleteLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  deleteText: { fontSize: 13, fontWeight: '500' },
});

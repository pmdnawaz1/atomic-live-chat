import React, { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { MODEL_CATALOG, CatalogModel } from './catalog';
import { isLlamaRnAvailable } from '../llm/llamaEngine';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';
import {
  collectModelFileUrls,
  deleteModelFiles,
  formatBytes,
  getDiskSpace,
  probeDownloadCapabilities,
  type DiskSpace,
} from './storage';

function StorageSection() {
  const theme = useTheme();
  const [disk, setDisk] = useState<DiskSpace | null>(null);

  useEffect(() => {
    void getDiskSpace().then(setDisk);
  }, []);

  // Hidden when the file-system module can't report storage — the picker
  // below still works, we just can't show the meter.
  if (!disk) return null;

  const usedFraction = disk.totalBytes > 0 ? Math.min(1, 1 - disk.freeBytes / disk.totalBytes) : 0;

  return (
    <View style={[styles.storage, { borderColor: theme.border }]}>
      <Text style={[styles.storageTitle, { color: theme.text }]}>Device storage</Text>
      <Text style={[styles.storageText, { color: theme.textMuted }]}>
        {formatBytes(disk.freeBytes)} free
        {disk.totalBytes > 0 ? ` of ${formatBytes(disk.totalBytes)}` : ''} — model weights live
        here, alongside everything else on the phone.
      </Text>
      {disk.totalBytes > 0 && (
        <View style={[styles.meter, { backgroundColor: theme.bgInput }]}>
          <View
            style={[
              styles.meterFill,
              { width: `${usedFraction * 100}%`, backgroundColor: theme.accent },
            ]}
          />
        </View>
      )}
    </View>
  );
}

function ModelCard({ item, index }: { item: CatalogModel; index: number }) {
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
                const caps = await probeDownloadCapabilities(collectModelFileUrls(item.config));
                if (!caps.canDelete) {
                  Alert.alert(
                    'Delete unavailable',
                    'This build cannot remove cached weights — free space from device Settings instead.'
                  );
                  return;
                }
                await deleteModelFiles(collectModelFileUrls(item.config));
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
    <Animated.View entering={FadeInDown.delay(index * 60).duration(260)}>
      <Pressable
        style={[
          styles.card,
          { borderColor: theme.border },
          isActive && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
        ]}
        onPress={() => {
          Haptics.selectionAsync();
          setActiveModel(item.id);
        }}
      >
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>{item.label}</Text>
          {isActive && <Text style={[styles.activeBadge, { color: theme.accent }]}>ACTIVE</Text>}
        </View>
        <Text style={[styles.cardMeta, { color: theme.textMuted }]}>
          {item.params} · {item.maker} · {item.license}
        </Text>
        <Text style={[styles.cardRole, { color: theme.text }]}>{item.role}</Text>
        <Text style={[styles.cardRam, { color: theme.textMuted }]}>
          Recommended: {item.recommendedRamGb}GB+ RAM
          {downloaded ? ' · ✓ On device' : ''}
        </Text>
        {downloaded && (
          <Pressable
            style={[styles.deleteButton, { borderColor: theme.border }]}
            disabled={deleting}
            onPress={handleDelete}
            accessibilityRole="button"
            accessibilityLabel={`Delete downloaded ${item.label} weights`}
          >
            <Text style={[styles.deleteText, { color: theme.danger }]}>
              {deleting ? 'Deleting…' : 'Delete weights to free space'}
            </Text>
          </Pressable>
        )}
      </Pressable>
    </Animated.View>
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
      <Text style={[styles.header, { color: theme.text }]}>Models</Text>
      <Text style={[styles.subheader, { color: theme.textMuted }]}>
        Weights download to this device on first use and stay local — nothing is uploaded anywhere.
      </Text>
      <FlatList
        data={MODEL_CATALOG}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={<StorageSection />}
        ListFooterComponent={
          <View style={[styles.custom, { borderColor: theme.border }]}>
            <Text style={[styles.storageTitle, { color: theme.text }]}>Custom GGUF files</Text>
            <Text style={[styles.storageText, { color: theme.textMuted }]}>
              Register a local `.gguf` to use it through the llama.rn fallback engine
              {!isLlamaRnAvailable()
                ? ' (llama.rn is not in this build yet — registration is saved for when it is)'
                : ''}
              .
            </Text>
            {customModels.map((m) => (
              <View key={m.id} style={styles.customRow}>
                <View style={styles.customText}>
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                    {m.label}
                  </Text>
                  <Text style={[styles.cardRam, { color: theme.textMuted }]} numberOfLines={1}>
                    {m.uri}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    removeCustomModel(m.id);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove custom model ${m.label}`}
                >
                  <Text style={[styles.deleteText, { color: theme.danger }]}>Remove</Text>
                </Pressable>
              </View>
            ))}
            <Pressable
              style={[styles.deleteButton, { borderColor: theme.border }]}
              onPress={() => void pickGguf()}
              accessibilityRole="button"
              accessibilityLabel="Register a local GGUF file"
            >
              <Text style={[styles.deleteText, { color: theme.accent }]}>
                + Register .gguf file
              </Text>
            </Pressable>
          </View>
        }
        renderItem={({ item, index }) => <ModelCard item={item} index={index} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  header: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  subheader: { fontSize: 13, marginTop: 4, marginBottom: 12 },
  list: { paddingBottom: 24, gap: 12 },
  storage: { borderWidth: 1, borderRadius: 12, padding: 14 },
  storageTitle: { fontSize: 14, fontWeight: '700' },
  storageText: { fontSize: 12, marginTop: 4 },
  custom: { borderWidth: 1, borderRadius: 12, padding: 14 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  customText: { flex: 1 },
  meter: { height: 6, borderRadius: 3, marginTop: 8, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 3 },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  activeBadge: { fontSize: 11, fontWeight: '700' },
  cardMeta: { fontSize: 12, marginTop: 2 },
  cardRole: { fontSize: 13, marginTop: 6 },
  cardRam: { fontSize: 12, marginTop: 6 },
  deleteButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    marginTop: 10,
    alignItems: 'center',
  },
  deleteText: { fontSize: 13, fontWeight: '600' },
});

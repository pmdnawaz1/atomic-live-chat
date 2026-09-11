import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MODEL_CATALOG } from './catalog';
import { useSettingsStore } from '../store/settingsStore';

export default function ModelsScreen() {
  const activeModelId = useSettingsStore((s) => s.activeModelId);
  const setActiveModel = useSettingsStore((s) => s.setActiveModel);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Text style={styles.header}>Models</Text>
      <Text style={styles.subheader}>
        Weights download to this device on first use and stay local — nothing is uploaded
        anywhere.
      </Text>
      <FlatList
        data={MODEL_CATALOG}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const isActive = item.id === activeModelId;
          return (
            <Pressable
              style={[styles.card, isActive && styles.cardActive]}
              onPress={() => setActiveModel(item.id)}
            >
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{item.label}</Text>
                {isActive && <Text style={styles.activeBadge}>ACTIVE</Text>}
              </View>
              <Text style={styles.cardMeta}>
                {item.params} · {item.maker} · {item.license}
              </Text>
              <Text style={styles.cardRole}>{item.role}</Text>
              <Text style={styles.cardRam}>Recommended: {item.recommendedRamGb}GB+ RAM</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 16 },
  header: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  subheader: { fontSize: 13, color: '#666', marginTop: 4, marginBottom: 12 },
  list: { paddingBottom: 24, gap: 12 },
  card: {
    borderWidth: 1,
    borderColor: '#e5e5e5',
    borderRadius: 12,
    padding: 14,
  },
  cardActive: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  activeBadge: { fontSize: 11, fontWeight: '700', color: '#2563eb' },
  cardMeta: { fontSize: 12, color: '#666', marginTop: 2 },
  cardRole: { fontSize: 13, marginTop: 6 },
  cardRam: { fontSize: 12, color: '#999', marginTop: 6 },
});

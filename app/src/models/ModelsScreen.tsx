import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { MODEL_CATALOG } from './catalog';
import { useSettingsStore } from '../store/settingsStore';
import { useTheme } from '../theme';

export default function ModelsScreen() {
  const theme = useTheme();
  const activeModelId = useSettingsStore((s) => s.activeModelId);
  const setActiveModel = useSettingsStore((s) => s.setActiveModel);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <Text style={[styles.header, { color: theme.text }]}>Models</Text>
      <Text style={[styles.subheader, { color: theme.textMuted }]}>
        Weights download to this device on first use and stay local — nothing is uploaded
        anywhere.
      </Text>
      <FlatList
        data={MODEL_CATALOG}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        renderItem={({ item, index }) => {
          const isActive = item.id === activeModelId;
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
                </Text>
              </Pressable>
            </Animated.View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  header: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  subheader: { fontSize: 13, marginTop: 4, marginBottom: 12 },
  list: { paddingBottom: 24, gap: 12 },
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
});

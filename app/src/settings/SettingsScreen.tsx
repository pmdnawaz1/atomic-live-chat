import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { PERSONAS } from '../personas';
import { SEARCH_PROVIDERS } from '../search';
import { useSettingsStore } from '../store/settingsStore';
import { PersonaId, SearchProviderId } from '../types';
import { useTheme } from '../theme';

export default function SettingsScreen() {
  const theme = useTheme();
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const setActivePersona = useSettingsStore((s) => s.setActivePersona);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const setSearchProvider = useSettingsStore((s) => s.setSearchProvider);
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const setApiKey = useSettingsStore((s) => s.setApiKey);

  const [keyDraft, setKeyDraft] = useState('');

  const provider = SEARCH_PROVIDERS[searchProviderId];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <FlatList
        data={[1]}
        keyExtractor={() => 'settings'}
        renderItem={() => (
          <View>
            <Text style={[styles.header, { color: theme.text }]}>Settings</Text>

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
                  Stored only on this device. Sent straight to {provider.label.split(' ')[0]},
                  never to us.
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
  input: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});

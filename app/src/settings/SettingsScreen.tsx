import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PERSONAS } from '../personas';
import { SEARCH_PROVIDERS } from '../search';
import { useSettingsStore } from '../store/settingsStore';
import { PersonaId, SearchProviderId } from '../types';

export default function SettingsScreen() {
  const activePersonaId = useSettingsStore((s) => s.activePersonaId);
  const setActivePersona = useSettingsStore((s) => s.setActivePersona);
  const searchProviderId = useSettingsStore((s) => s.searchProviderId);
  const setSearchProvider = useSettingsStore((s) => s.setSearchProvider);
  const apiKeys = useSettingsStore((s) => s.apiKeys);
  const setApiKey = useSettingsStore((s) => s.setApiKey);

  const [keyDraft, setKeyDraft] = useState('');

  const provider = SEARCH_PROVIDERS[searchProviderId];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <FlatList
        data={[1]}
        keyExtractor={() => 'settings'}
        renderItem={() => (
          <View>
            <Text style={styles.header}>Settings</Text>

            <Text style={styles.sectionTitle}>Persona</Text>
            <Text style={styles.sectionHint}>
              Changes the assistant's system prompt and default model per use case.
            </Text>
            {(Object.values(PERSONAS)).map((persona) => {
              const isActive = persona.id === activePersonaId;
              return (
                <Pressable
                  key={persona.id}
                  style={[styles.row, isActive && styles.rowActive]}
                  onPress={() => setActivePersona(persona.id as PersonaId)}
                >
                  <Text style={styles.rowTitle}>{persona.label}</Text>
                  <Text style={styles.rowDesc}>{persona.description}</Text>
                </Pressable>
              );
            })}

            <Text style={styles.sectionTitle}>Web search provider</Text>
            <Text style={styles.sectionHint}>
              Every option here is called directly from your phone — none of it goes through our
              server. Only DuckDuckGo needs no key.
            </Text>
            {Object.values(SEARCH_PROVIDERS).map((p) => {
              const isActive = p.id === searchProviderId;
              return (
                <Pressable
                  key={p.id}
                  style={[styles.row, isActive && styles.rowActive]}
                  onPress={() => setSearchProvider(p.id as SearchProviderId)}
                >
                  <Text style={styles.rowTitle}>{p.label}</Text>
                </Pressable>
              );
            })}

            {provider.requiresApiKey && (
              <View style={styles.keySection}>
                <Text style={styles.sectionTitle}>{provider.label} API key</Text>
                <Text style={styles.sectionHint}>
                  Stored only on this device. Sent straight to {provider.label.split(' ')[0]},
                  never to us.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder={apiKeys[searchProviderId] ? '•••••••• (saved)' : 'Paste API key'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  value={keyDraft}
                  onChangeText={setKeyDraft}
                  onSubmitEditing={() => {
                    if (keyDraft.trim()) setApiKey(searchProviderId, keyDraft.trim());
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
  container: { flex: 1, backgroundColor: '#fff', paddingHorizontal: 16 },
  header: { fontSize: 22, fontWeight: '700', marginTop: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 18, marginBottom: 2 },
  sectionHint: { fontSize: 12, color: '#666', marginBottom: 8 },
  row: {
    borderWidth: 1,
    borderColor: '#e5e5e5',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  rowActive: { borderColor: '#2563eb', backgroundColor: '#eff6ff' },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowDesc: { fontSize: 12, color: '#666', marginTop: 2 },
  keySection: { marginBottom: 24 },
  input: {
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});

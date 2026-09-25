import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { WebView, WebViewNavigation, WebViewProps } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { useOffline } from '../network/useOffline';
import type { RootTabParamList } from '../navigation/RootNavigator';

// react-native-webview 14.x types WebView as a plain FunctionComponent
// without RefAttributes, which React 19's/TS's JSX ref checking rejects
// outright (every prop, not just ref, resolves to `never`). Recast it as a
// ref-accepting component so we can still call goBack/goForward/reload.
const WebViewWithRef = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewInstance> }
>;

interface WebViewInstance {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
}

interface Tab {
  id: string;
  url: string;
}

const HOME_URL = 'https://duckduckgo.com/';

function newTabId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return HOME_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Looks like a domain (has a dot, no spaces) -> treat as a URL, else search.
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(trimmed)) return `https://${trimmed}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

function shortLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host || 'New tab';
  } catch {
    return 'New tab';
  }
}

export default function BrowserScreen() {
  const theme = useTheme();
  const offline = useOffline();
  const route = useRoute<RouteProp<RootTabParamList, 'Browser'>>();
  const webviewRef = useRef<WebViewInstance>(null);

  const [tabs, setTabs] = useState<Tab[]>([{ id: newTabId(), url: HOME_URL }]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [addressInput, setAddressInput] = useState(HOME_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loading, setLoading] = useState(false);

  const activeTab = tabs.find((t) => t.id === (activeId ?? tabs[0]?.id)) ?? tabs[0]!;
  const currentUrl = activeTab.url;

  // Deep links from chat (citations, search results) arrive as route params.
  // A pristine home tab is reused; otherwise a new tab is opened.
  const incomingUrl = route.params?.url;
  useEffect(() => {
    if (!incomingUrl) return;
    setTabs((prev) => {
      const active = prev.find((t) => t.id === (activeId ?? prev[0]?.id)) ?? prev[0]!;
      if (active.url === HOME_URL) {
        return prev.map((t) => (t.id === active.id ? { ...t, url: incomingUrl } : t));
      }
      const tab = { id: newTabId(), url: incomingUrl };
      setActiveId(tab.id);
      return [...prev, tab];
    });
    setAddressInput(incomingUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingUrl]);

  const navigate = () => {
    const target = normalizeUrl(addressInput);
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: target } : t)));
  };

  const openTab = () => {
    const tab = { id: newTabId(), url: HOME_URL };
    Haptics.selectionAsync();
    setTabs((prev) => [...prev, tab]);
    setActiveId(tab.id);
    setAddressInput(HOME_URL);
  };

  const closeTab = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTabs((prev) => {
      if (prev.length === 1) return [{ id: newTabId(), url: HOME_URL }];
      const next = prev.filter((t) => t.id !== id);
      if (id === (activeId ?? prev[0]?.id)) setActiveId(next[next.length - 1]!.id);
      return next;
    });
  };

  const switchTab = (id: string) => {
    Haptics.selectionAsync();
    setActiveId(id);
    const tab = tabs.find((t) => t.id === id);
    if (tab) setAddressInput(tab.url);
    setCanGoBack(false);
    setCanGoForward(false);
  };

  const onNavigationStateChange = (nav: WebViewNavigation) => {
    setAddressInput(nav.url);
    setCanGoBack(nav.canGoBack);
    setCanGoForward(nav.canGoForward);
    setLoading(nav.loading);
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: nav.url } : t)));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.tabStrip, { borderBottomColor: theme.border }]}
        contentContainerStyle={styles.tabStripContent}
      >
        {tabs.map((t) => {
          const active = t.id === activeTab.id;
          return (
            <View
              key={t.id}
              style={[
                styles.tab,
                { borderColor: theme.border },
                active && { borderColor: theme.accent, backgroundColor: theme.accentMuted },
              ]}
            >
              <Pressable
                style={styles.tabLabelWrap}
                onPress={() => switchTab(t.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Browser tab: ${shortLabel(t.url)}${active ? ', selected' : ''}`}
              >
                <Text
                  style={[styles.tabLabel, { color: active ? theme.text : theme.textMuted }]}
                  numberOfLines={1}
                >
                  {shortLabel(t.url)}
                </Text>
              </Pressable>
              {tabs.length > 1 && (
                <Pressable
                  onPress={() => closeTab(t.id)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Close tab ${shortLabel(t.url)}`}
                >
                  <Text style={[styles.tabClose, { color: theme.textMuted }]}>×</Text>
                </Pressable>
              )}
            </View>
          );
        })}
        <Pressable
          style={[styles.newTab, { borderColor: theme.border }]}
          onPress={openTab}
          accessibilityRole="button"
          accessibilityLabel="Open new tab"
        >
          <Text style={[styles.newTabText, { color: theme.accent }]}>+</Text>
        </Pressable>
      </ScrollView>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.addressBar, { borderBottomColor: theme.border }]}>
          <TextInput
            style={[styles.addressInput, { backgroundColor: theme.bgInput, color: theme.text }]}
            value={addressInput}
            onChangeText={setAddressInput}
            onSubmitEditing={navigate}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            placeholder="Search or enter a URL"
            placeholderTextColor={theme.textMuted}
          />
          <Pressable
            style={[styles.goButton, { backgroundColor: theme.accent }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              navigate();
            }}
          >
            <Text style={styles.goButtonText}>Go</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {offline ? (
        <View style={styles.offlineWrap}>
          <Text style={[styles.offlineText, { color: theme.textMuted }]}>
            You&apos;re offline. Browsing will resume when connectivity returns.
          </Text>
        </View>
      ) : (
        // Only the active tab mounts a WebView — inactive tabs keep just their
        // URL, so we never pay N WebView init costs (see GAPS performance).
        <WebViewWithRef
          key={activeTab.id}
          ref={webviewRef}
          source={{ uri: currentUrl }}
          onNavigationStateChange={onNavigationStateChange}
          style={styles.webview}
        />
      )}

      <View style={[styles.toolbar, { borderTopColor: theme.border }]}>
        <Pressable
          style={styles.toolbarButton}
          disabled={!canGoBack}
          onPress={() => webviewRef.current?.goBack()}
        >
          <Text style={[styles.toolbarText, { color: canGoBack ? theme.accent : theme.textMuted }]}>
            ◀ Back
          </Text>
        </Pressable>
        <Pressable
          style={styles.toolbarButton}
          disabled={!canGoForward}
          onPress={() => webviewRef.current?.goForward()}
        >
          <Text
            style={[styles.toolbarText, { color: canGoForward ? theme.accent : theme.textMuted }]}
          >
            Forward ▶
          </Text>
        </Pressable>
        <Pressable style={styles.toolbarButton} onPress={() => webviewRef.current?.reload()}>
          <Text style={[styles.toolbarText, { color: theme.accent }]}>
            {loading ? '…' : '⟳ Reload'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabStrip: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  tabStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 5,
    maxWidth: 160,
  },
  tabLabelWrap: { flexShrink: 1 },
  tabLabel: { fontSize: 12, fontWeight: '600' },
  tabClose: { fontSize: 16, fontWeight: '700', paddingHorizontal: 6 },
  newTab: {
    borderWidth: 1,
    borderRadius: 14,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newTabText: { fontSize: 18, fontWeight: '700', marginTop: -2 },
  addressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  addressInput: {
    flex: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  goButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  goButtonText: { color: '#fff', fontWeight: '600' },
  webview: { flex: 1 },
  offlineWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  offlineText: { fontSize: 14, textAlign: 'center' },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolbarButton: { paddingHorizontal: 12, paddingVertical: 6 },
  toolbarText: { fontSize: 15 },
});

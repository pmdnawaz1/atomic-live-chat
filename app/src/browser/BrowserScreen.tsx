import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { WebView, WebViewNavigation, WebViewProps } from 'react-native-webview';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { useOffline } from '../network/useOffline';
import { Icon, IconButton } from '../ui/Icon';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import { fetchPageText } from '../search/readability';
import type { RootStackParamList } from '../navigation/RootNavigator';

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
  const route = useRoute<RouteProp<RootStackParamList, 'Browser'>>();
  const webviewRef = useRef<WebViewInstance>(null);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const [tabsOpen, setTabsOpen] = useState(false);

  const incomingUrl = route.params?.url;
  const [tabs, setTabs] = useState<Tab[]>(() => [{ id: newTabId(), url: incomingUrl ?? HOME_URL }]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [addressInput, setAddressInput] = useState(incomingUrl ?? HOME_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loading, setLoading] = useState(false);

  const activeTab = tabs.find((t) => t.id === (activeId ?? tabs[0]?.id)) ?? tabs[0]!;
  const currentUrl = activeTab.url;

  const [handledUrl, setHandledUrl] = useState(incomingUrl);
  if (incomingUrl && incomingUrl !== handledUrl) {
    setHandledUrl(incomingUrl);
    if (activeTab.url === HOME_URL) {
      setTabs(tabs.map((t) => (t.id === activeTab.id ? { ...t, url: incomingUrl } : t)));
    } else {
      const tab = { id: `${tabs.length}-${incomingUrl}`, url: incomingUrl };
      setTabs([...tabs, tab]);
      setActiveId(tab.id);
    }
    setAddressInput(incomingUrl);
  }

  const sendTabToChat = async (targetUrl: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const label = shortLabel(targetUrl);
    let block = `Browser page reference — ${label} (${targetUrl})`;
    try {
      const text = await fetchPageText(targetUrl, 2000);
      if (text) {
        block = `Saved page context from browser — ${label} (${targetUrl}):\n${text}`;
      }
    } catch {
      // Fallback to title and URL
    }
    navigation.navigate('Chat', { pendingContext: { label, block } });
  };

  const navigate = () => {
    const target = normalizeUrl(addressInput);
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: target } : t)));
  };

  const goHome = () => {
    setAddressInput(HOME_URL);
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: HOME_URL } : t)));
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
      <View style={styles.topBar}>
        <IconButton
          name="chevron-back"
          size={24}
          label="Back to chat"
          onPress={() => navigation.goBack()}
        />
        <View style={[styles.address, { backgroundColor: theme.bgInput }]}>
          <Icon
            name={currentUrl.startsWith('https://') ? 'lock-closed' : 'search'}
            size={14}
            color={theme.textMuted}
          />
          <TextInput
            style={[styles.addressInput, { color: theme.text }]}
            value={addressInput}
            onChangeText={setAddressInput}
            onSubmitEditing={navigate}
            selectTextOnFocus
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            placeholder="Search or type URL"
            placeholderTextColor={theme.textFaint}
          />
        </View>

        <IconButton
          name="chatbubble-ellipses-outline"
          size={20}
          label="Send tab to chat context"
          onPress={() => void sendTabToChat(currentUrl)}
        />
        <IconButton
          name={loading ? 'close' : 'refresh'}
          size={20}
          label={loading ? 'Stop loading' : 'Reload'}
          onPress={() => webviewRef.current?.reload()}
        />
      </View>
      {loading ? <View style={[styles.loadingBar, { backgroundColor: theme.highlight }]} /> : null}

      {offline ? (
        <View style={styles.offlineWrap}>
          <Icon name="cloud-offline-outline" size={36} color={theme.textMuted} />
          <Text style={[styles.offlineText, { color: theme.textMuted }]}>
            You&apos;re offline. Browsing resumes when you reconnect.
          </Text>
        </View>
      ) : (
        <WebViewWithRef
          key={activeTab.id}
          ref={webviewRef}
          source={{ uri: currentUrl }}
          onNavigationStateChange={onNavigationStateChange}
          style={styles.webview}
        />
      )}

      <View
        style={[
          styles.toolbar,
          { borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, 6) },
        ]}
      >
        <IconButton
          name="chevron-back"
          label="Page back"
          disabled={!canGoBack}
          onPress={() => webviewRef.current?.goBack()}
        />
        <IconButton
          name="chevron-forward"
          label="Page forward"
          disabled={!canGoForward}
          onPress={() => webviewRef.current?.goForward()}
        />
        <IconButton name="add" size={26} label="New tab" onPress={openTab} />
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setTabsOpen(true);
          }}
          style={styles.tabsButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${tabs.length} open tabs`}
        >
          <View style={[styles.tabsCount, { borderColor: theme.text }]}>
            <Text style={[styles.tabsCountText, { color: theme.text }]}>{tabs.length}</Text>
          </View>
        </Pressable>
        <IconButton name="home-outline" label="Home" onPress={goHome} />
      </View>

      <Sheet visible={tabsOpen} onClose={() => setTabsOpen(false)} title="Tabs">
        <ListGroup>
          {tabs.map((t) => (
            <ListRow
              key={t.id}
              icon="globe-outline"
              title={shortLabel(t.url)}
              subtitle={t.url}
              selected={t.id === activeTab.id}
              onPress={() => {
                switchTab(t.id);
                setTabsOpen(false);
              }}
              right={
                <View style={styles.tabActions}>
                  <IconButton
                    name="chatbubble-ellipses-outline"
                    size={18}
                    label={`Send tab ${shortLabel(t.url)} to chat context`}
                    color={theme.accent}
                    onPress={() => {
                      setTabsOpen(false);
                      void sendTabToChat(t.url);
                    }}
                  />
                  <IconButton
                    name="close"
                    size={18}
                    label={`Close tab ${shortLabel(t.url)}`}
                    color={theme.textMuted}
                    onPress={() => closeTab(t.id)}
                  />
                </View>
              }
            />
          ))}
          <ListRow
            icon="add"
            title="New tab"
            onPress={() => {
              openTab();
              setTabsOpen(false);
            }}
          />
        </ListGroup>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    height: 56,
  },
  address: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 20,
    paddingHorizontal: 14,
    height: 40,
  },
  addressInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  loadingBar: { height: 2, width: '100%' },
  webview: { flex: 1 },
  offlineWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  offlineText: { fontSize: 15, textAlign: 'center' },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tabsButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  tabsCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabsCountText: { fontSize: 12, fontWeight: '700' },
  tabActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import {
  WebView,
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewProps,
} from 'react-native-webview';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { probe } from '../logging/probes';
import { useOffline } from '../network/useOffline';
import { Icon, IconButton } from '../ui/Icon';
import { Sheet, ListGroup, ListRow } from '../ui/Sheet';
import { fetchPageText } from '../search/readability';
import type { RootStackParamList } from '../navigation/RootNavigator';
import {
  Tab,
  applyIncomingUrl,
  closeTabState,
  newTabId,
  normalizeUrl,
  resolveActiveTab,
  shortLabel,
} from './tabs';
import {
  PAGE_CONTEXT_CHARS,
  PAGE_TEXT_SCRIPT,
  RenderedPageText,
  composePageContextBlock,
  parsePageTextMessage,
  samePageUrl,
} from './pageContext';

const WebViewWithRef = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewInstance> }
>;

interface WebViewInstance {
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stopLoading: () => void;
}

const HOME_URL = 'https://duckduckgo.com/';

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

  const activeTab = resolveActiveTab(tabs, activeId);
  const currentUrl = activeTab.url;

  // Live ref mirror of the active tab id: navigation events must attribute
  // URLs to the tab that fired them, not to whatever the render closure held.
  const activeIdRef = useRef(activeTab.id);
  useEffect(() => {
    activeIdRef.current = activeTab.id;
  }, [activeTab.id]);

  // Latest rendered page text posted back by the injected script.
  const renderedTextRef = useRef<RenderedPageText | null>(null);

  // Deep-link handling belongs in an effect: route params are external
  // navigation state, and creating tabs during render is a render-phase side
  // effect. Guarded by handledUrl, so each URL syncs exactly once.
  const [handledUrl, setHandledUrl] = useState(incomingUrl);
  useEffect(() => {
    if (!incomingUrl || incomingUrl === handledUrl) return;
    // Route params are external navigation state; syncing them into tab
    // state here (guarded, once per URL) is the sanctioned placement.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHandledUrl(incomingUrl);
    const next = applyIncomingUrl(tabs, activeId, incomingUrl, HOME_URL);
    setTabs(next.tabs);
    setActiveId(next.activeId);
    setAddressInput(next.addressInput);
    // tabs/activeId are read fresh from the closure each render; the
    // handledUrl guard makes re-runs no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingUrl, handledUrl]);

  const sendTabToChat = async (targetUrl: string) => {
    const label = shortLabel(targetUrl);
    // Prefer the live page's rendered text (JS-rendered content included);
    // fall back to a blind re-fetch only when nothing was captured for it.
    const rendered = renderedTextRef.current;
    const renderedText = rendered && samePageUrl(rendered.url, targetUrl) ? rendered.text : null;
    let fetchedText: string | null = null;
    if (!renderedText) {
      try {
        fetchedText = await fetchPageText(targetUrl, PAGE_CONTEXT_CHARS);
      } catch {
        fetchedText = null;
      }
    }
    const { block, hasContent } = composePageContextBlock({
      label,
      url: targetUrl,
      renderedText,
      fetchedText,
    });
    if (hasContent) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        'Page content unavailable',
        offline
          ? 'You are offline, so only the page link was sent to chat — no page text.'
          : 'This page could not be read, so only its link was sent to chat — no page text.'
      );
    }
    probe('browser.send-to-chat', true, label.slice(0, 60));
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
    probe('browser.tab-open');
    setTabs((prev) => [...prev, tab]);
    setActiveId(tab.id);
    setAddressInput(HOME_URL);
  };

  const closeTab = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    probe('browser.tab-close');
    const next = closeTabState(tabs, activeId, id, HOME_URL);
    setTabs(next.tabs);
    setActiveId(next.activeId);
    if (next.didReset) {
      setAddressInput(HOME_URL);
      setCanGoBack(false);
      setCanGoForward(false);
      setLoading(false);
    }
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
    probe('browser.navigate');
    setAddressInput(nav.url);
    setCanGoBack(nav.canGoBack);
    setCanGoForward(nav.canGoForward);
    setLoading(nav.loading);
    const firingId = activeIdRef.current;
    setTabs((prev) => prev.map((t) => (t.id === firingId ? { ...t, url: nav.url } : t)));
  };

  const onWebViewMessage = (event: WebViewMessageEvent) => {
    const parsed = parsePageTextMessage(event.nativeEvent.data);
    if (parsed) renderedTextRef.current = parsed;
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
          onPress={() => {
            if (loading) webviewRef.current?.stopLoading();
            else webviewRef.current?.reload();
          }}
        />
      </View>
      {loading ? <View style={[styles.loadingBar, { backgroundColor: theme.highlight }]} /> : null}

      <View style={styles.webWrap}>
        <WebViewWithRef
          key={activeTab.id}
          ref={webviewRef}
          source={{ uri: currentUrl }}
          onNavigationStateChange={onNavigationStateChange}
          onMessage={onWebViewMessage}
          injectedJavaScript={PAGE_TEXT_SCRIPT}
          onError={() => setLoading(false)}
          renderError={() => (
            <View style={styles.errorWrap}>
              <Icon name="cloud-offline-outline" size={36} color={theme.textMuted} />
              <Text style={[styles.errorText, { color: theme.textMuted }]}>
                This page failed to load.
              </Text>
              <Pressable
                onPress={() => webviewRef.current?.reload()}
                style={[styles.retryButton, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Retry loading page"
              >
                <Text style={[styles.retryText, { color: theme.text }]}>Retry</Text>
              </Pressable>
            </View>
          )}
          style={styles.webview}
        />
        {offline ? (
          <View style={[styles.offlineBanner, { backgroundColor: theme.bg }]} pointerEvents="none">
            <Icon name="cloud-offline-outline" size={16} color={theme.textMuted} />
            <Text style={[styles.offlineBannerText, { color: theme.textMuted }]}>
              You&apos;re offline — showing the loaded page.
            </Text>
          </View>
        ) : null}
      </View>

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
  webWrap: { flex: 1 },
  webview: { flex: 1 },
  offlineBanner: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    opacity: 0.95,
  },
  offlineBannerText: { fontSize: 13 },
  errorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  errorText: { fontSize: 15, textAlign: 'center' },
  retryButton: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  retryText: { fontSize: 15, fontWeight: '600' },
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

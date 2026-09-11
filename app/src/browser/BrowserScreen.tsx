import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, WebViewNavigation, WebViewProps } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';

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

const HOME_URL = 'https://duckduckgo.com/';

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return HOME_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Looks like a domain (has a dot, no spaces) -> treat as a URL, else search.
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(trimmed)) return `https://${trimmed}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

export default function BrowserScreen() {
  const theme = useTheme();
  const webviewRef = useRef<WebViewInstance>(null);
  const [addressInput, setAddressInput] = useState(HOME_URL);
  const [currentUrl, setCurrentUrl] = useState(HOME_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loading, setLoading] = useState(false);

  const navigate = () => {
    const target = normalizeUrl(addressInput);
    setCurrentUrl(target);
  };

  const onNavigationStateChange = (nav: WebViewNavigation) => {
    setAddressInput(nav.url);
    setCanGoBack(nav.canGoBack);
    setCanGoForward(nav.canGoForward);
    setLoading(nav.loading);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top']}>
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

      <WebViewWithRef
        ref={webviewRef}
        source={{ uri: currentUrl }}
        onNavigationStateChange={onNavigationStateChange}
        style={styles.webview}
      />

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
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolbarButton: { paddingHorizontal: 12, paddingVertical: 6 },
  toolbarText: { fontSize: 15 },
});

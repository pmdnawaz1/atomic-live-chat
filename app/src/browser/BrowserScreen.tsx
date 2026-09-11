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
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.addressBar}>
          <TextInput
            style={styles.addressInput}
            value={addressInput}
            onChangeText={setAddressInput}
            onSubmitEditing={navigate}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            placeholder="Search or enter a URL"
          />
          <Pressable style={styles.goButton} onPress={navigate}>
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

      <View style={styles.toolbar}>
        <Pressable
          style={styles.toolbarButton}
          disabled={!canGoBack}
          onPress={() => webviewRef.current?.goBack()}
        >
          <Text style={[styles.toolbarText, !canGoBack && styles.disabled]}>◀ Back</Text>
        </Pressable>
        <Pressable
          style={styles.toolbarButton}
          disabled={!canGoForward}
          onPress={() => webviewRef.current?.goForward()}
        >
          <Text style={[styles.toolbarText, !canGoForward && styles.disabled]}>Forward ▶</Text>
        </Pressable>
        <Pressable style={styles.toolbarButton} onPress={() => webviewRef.current?.reload()}>
          <Text style={styles.toolbarText}>{loading ? '…' : '⟳ Reload'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  addressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ddd',
  },
  addressInput: {
    flex: 1,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  goButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#2563eb',
    borderRadius: 8,
  },
  goButtonText: { color: '#fff', fontWeight: '600' },
  webview: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#ddd',
  },
  toolbarButton: { paddingHorizontal: 12, paddingVertical: 6 },
  toolbarText: { fontSize: 15, color: '#2563eb' },
  disabled: { color: '#bbb' },
});

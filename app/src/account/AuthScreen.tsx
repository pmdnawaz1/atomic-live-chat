import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { ApiError } from '../sync/api';
import { useSessionStore } from '../sync/sessionStore';
import { loginWithPassword, logoutEverywhere, registerWithPassword } from '../sync/syncEngine';

function friendlyError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'ACCOUNT_LOCKED':
        return 'Too many attempts. Please wait a bit and try again.';
      case 'INVALID_CREDENTIALS':
        return 'Wrong email or password.';
      case 'EMAIL_TAKEN':
        return 'That email is already registered. Try signing in.';
      case 'RATE_LIMITED':
        return 'Too many attempts. Please wait and try again.';
      default:
        return err.message || 'Something went wrong.';
    }
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

/**
 * Account sign-in UI (unit 4, app side). Rendered inside Settings → Account.
 * Signed out, it collects email + password for register/login; signed in, it
 * shows the account and offers sign-out. Tokens go to SecureStore; only the
 * email/user id is persisted in the session store.
 */
export default function AuthScreen() {
  const theme = useTheme();
  const userId = useSessionStore((s) => s.userId);
  const email = useSessionStore((s) => s.email);
  const baseUrl = useSessionStore((s) => s.baseUrl);
  const setBaseUrl = useSessionStore((s) => s.setBaseUrl);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [emailDraft, setEmailDraft] = useState('');
  const [password, setPassword] = useState('');
  const [serverDraft, setServerDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (userId) {
    return (
      <View>
        <Text style={[styles.signedIn, { color: theme.text }]}>Signed in as {email}</Text>
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Threads, settings, and pinned memory sync across your devices. API keys never leave this
          phone.
        </Text>
        <Pressable
          style={[styles.button, { borderColor: theme.border }]}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError(null);
            logoutEverywhere()
              .catch((err) => setError(friendlyError(err)))
              .finally(() => setBusy(false));
          }}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          {busy ? (
            <ActivityIndicator size="small" color={theme.text} />
          ) : (
            <Text style={[styles.buttonText, { color: theme.text }]}>Sign out</Text>
          )}
        </Pressable>
        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      </View>
    );
  }

  const submit = () => {
    const cleanEmail = emailDraft.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    const action =
      mode === 'register'
        ? registerWithPassword(cleanEmail, password)
        : loginWithPassword(cleanEmail, password);
    action
      .then(() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPassword('');
      })
      .catch((err) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setError(friendlyError(err));
      })
      .finally(() => setBusy(false));
  };

  return (
    <View>
      <Text style={[styles.hint, { color: theme.textMuted }]}>
        Sign in to sync chats, settings, and memory between devices. Everything still works offline
        and signed out.
      </Text>
      <View style={styles.modeRow}>
        {(['login', 'register'] as const).map((m) => (
          <Pressable
            key={m}
            style={[
              styles.modeButton,
              { borderColor: theme.border },
              mode === m && { backgroundColor: theme.accentMuted, borderColor: theme.accent },
            ]}
            onPress={() => {
              Haptics.selectionAsync();
              setMode(m);
              setError(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={m === 'login' ? 'Sign in mode' : 'Register mode'}
          >
            <Text style={[styles.modeText, { color: theme.text }]}>
              {m === 'login' ? 'Sign in' : 'Register'}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
        placeholder="Email"
        placeholderTextColor={theme.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        value={emailDraft}
        onChangeText={setEmailDraft}
      />
      <TextInput
        style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
        placeholder="Password (min 12 characters)"
        placeholderTextColor={theme.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <TextInput
        style={[styles.input, { backgroundColor: theme.bgInput, color: theme.text }]}
        placeholder="Server URL"
        placeholderTextColor={theme.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        defaultValue={baseUrl}
        onChangeText={setServerDraft}
        onEndEditing={() => {
          if (serverDraft !== null) setBaseUrl(serverDraft);
          setServerDraft(null);
        }}
      />
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      <Pressable
        style={[styles.primaryButton, { backgroundColor: theme.accent }]}
        disabled={busy}
        onPress={submit}
        accessibilityRole="button"
        accessibilityLabel={mode === 'login' ? 'Sign in' : 'Create account'}
      >
        {busy ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text style={styles.primaryText}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 12, marginBottom: 10 },
  signedIn: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  modeButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  modeText: { fontSize: 13, fontWeight: '600' },
  input: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 8,
  },
  error: { fontSize: 12, marginBottom: 8 },
  primaryButton: { borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 2 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  button: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonText: { fontSize: 14, fontWeight: '600' },
});

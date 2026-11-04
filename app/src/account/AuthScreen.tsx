import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../theme';
import { probe } from '../logging/probes';
import { ApiError } from '../sync/api';
import { useSessionStore } from '../sync/sessionStore';
import {
  changePassword,
  loginWithPassword,
  logoutEverywhere,
  registerWithPassword,
  useSyncStore,
} from '../sync/syncEngine';
import { fetchWithTimeout } from '../search/fetchWithTimeout';
import { ListRow } from '../ui/Sheet';
import { Icon, IconButton, type IconName } from '../ui/Icon';

const MIN_PASSWORD = 12;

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
  if (err instanceof Error) {
    return /network request failed|timed out/i.test(err.message)
      ? "Can't reach the server. Check the server URL and your connection."
      : err.message;
  }
  return 'Something went wrong.';
}

function InputRow({
  icon,
  secure,
  ...props
}: { icon: IconName; secure?: boolean } & React.ComponentProps<typeof TextInput>) {
  const theme = useTheme();
  const [hidden, setHidden] = useState(true);
  return (
    <View style={styles.inputRow}>
      <Icon name={icon} size={20} color={theme.textMuted} />
      <TextInput
        style={[styles.input, { color: theme.text }]}
        placeholderTextColor={theme.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={secure && hidden}
        {...props}
      />
      {secure ? (
        <IconButton
          name={hidden ? 'eye-outline' : 'eye-off-outline'}
          size={19}
          color={theme.textMuted}
          label={hidden ? 'Show password' : 'Hide password'}
          onPress={() => setHidden((h) => !h)}
          style={styles.eye}
        />
      ) : null}
    </View>
  );
}

function Separator() {
  const theme = useTheme();
  return <View style={[styles.separator, { backgroundColor: theme.border }]} />;
}

function PrimaryButton({
  label,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.primaryButton,
        { backgroundColor: theme.accent },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.8 },
      ]}
      disabled={busy || disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy || disabled, busy }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={theme.textOnAccent} />
      ) : (
        <Text style={[styles.primaryText, { color: theme.textOnAccent }]}>{label}</Text>
      )}
    </Pressable>
  );
}

type ServerState = 'checking' | 'ok' | 'down';

/** Pings `<server>/healthz` so a wrong URL (localhost vs tunnel) shows up before sign-in fails. */
function useServerCheck(url: string): ServerState {
  const base = url.trim().replace(/\/+$/, '');
  const valid = /^https?:\/\/\S+$/.test(base);
  // Result is keyed by the URL it was computed for, so a new URL reads as
  // "checking" until its own ping answers — no synchronous setState needed.
  const [result, setResult] = useState<{ base: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    fetchWithTimeout(`${base}/healthz`, {}, 5000)
      .then((res) => {
        if (!cancelled) setResult({ base, ok: res.ok });
      })
      .catch(() => {
        if (!cancelled) setResult({ base, ok: false });
      });
    return () => {
      cancelled = true;
    };
  }, [base, valid]);
  if (!valid) return 'down';
  if (!result || result.base !== base) return 'checking';
  return result.ok ? 'ok' : 'down';
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (next.length < MIN_PASSWORD) {
      setError(`New password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (next !== confirm) {
      setError("New passwords don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    changePassword(current, next)
      .then(() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onDone();
      })
      .catch((err) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setError(
          err instanceof ApiError && err.code === 'INVALID_CREDENTIALS'
            ? 'Current password is incorrect.'
            : friendlyError(err)
        );
      })
      .finally(() => setBusy(false));
  };

  return (
    <View>
      <Separator />
      <InputRow
        icon="lock-closed-outline"
        placeholder="Current password"
        secure
        value={current}
        onChangeText={setCurrent}
      />
      <Separator />
      <InputRow
        icon="key-outline"
        placeholder={`New password (${MIN_PASSWORD}+ characters)`}
        secure
        value={next}
        onChangeText={setNext}
      />
      <Separator />
      <InputRow
        icon="key-outline"
        placeholder="Confirm new password"
        secure
        value={confirm}
        onChangeText={setConfirm}
        onSubmitEditing={submit}
      />
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      <Text style={[styles.hint, { color: theme.textFaint }]}>
        Other devices will be signed out.
      </Text>
      <PrimaryButton
        label="Update password"
        busy={busy}
        disabled={!current || !next || !confirm}
        onPress={submit}
      />
    </View>
  );
}

/**
 * Account UI, rendered inside Settings → Account. Signed out: sign in /
 * create account with a live server check. Signed in: account row, change
 * password, sign out. Tokens live in SecureStore; only email/user id persist.
 */
export default function AuthScreen({ syncSubtitle }: { syncSubtitle?: string }) {
  const theme = useTheme();
  const userId = useSessionStore((s) => s.userId);
  const email = useSessionStore((s) => s.email);
  const baseUrl = useSessionStore((s) => s.baseUrl);
  const setBaseUrl = useSessionStore((s) => s.setBaseUrl);
  const syncStatus = useSyncStore((s) => s.status);
  const syncError = useSyncStore((s) => s.lastError);

  useEffect(() => {
    probe('nav.auth');
  }, []);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [emailDraft, setEmailDraft] = useState('');
  const [password, setPassword] = useState('');
  const [serverDraft, setServerDraft] = useState(baseUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  // Check the draft being typed, not the last committed URL, so the
  // indicator answers the text on screen while editing.
  const server = useServerCheck(serverDraft);

  if (userId) {
    return (
      <View>
        <ListRow
          icon="person-circle-outline"
          title={email ?? 'Signed in'}
          subtitle={syncSubtitle}
        />
        <Separator />
        <ListRow
          icon="key-outline"
          title="Change password"
          subtitle={passwordChanged ? 'Password updated' : undefined}
          right={
            <Icon
              name={changingPassword ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.textFaint}
            />
          }
          onPress={() => {
            setPasswordChanged(false);
            setChangingPassword((v) => !v);
          }}
        />
        {changingPassword ? (
          <ChangePasswordForm
            onDone={() => {
              setChangingPassword(false);
              setPasswordChanged(true);
            }}
          />
        ) : null}
        <Separator />
        <ListRow
          icon="log-out-outline"
          title={busy ? 'Signing out…' : 'Sign out'}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError(null);
            logoutEverywhere()
              .catch((err) => setError(friendlyError(err)))
              .finally(() => setBusy(false));
          }}
        />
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
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    // Commit the URL draft here too: it otherwise lands only on blur/submit
    // of that field, so tapping Sign in right after editing would sign into
    // the stale URL.
    setBaseUrl(serverDraft);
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

  const expired = syncStatus === 'signed-out' && syncError;
  const serverNote: Record<ServerState, { icon: IconName; text: string; color: string }> = {
    checking: { icon: 'ellipsis-horizontal', text: 'Checking server…', color: theme.textFaint },
    ok: { icon: 'checkmark-circle', text: 'Server reachable', color: theme.textMuted },
    down: { icon: 'alert-circle', text: "Can't reach this server", color: theme.danger },
  };
  const note = serverNote[server];

  return (
    <View style={styles.form}>
      {expired ? (
        <View style={[styles.banner, { backgroundColor: theme.bgPressed }]}>
          <Icon name="time-outline" size={16} color={theme.textMuted} />
          <Text style={[styles.bannerText, { color: theme.text }]}>{syncError}</Text>
        </View>
      ) : null}
      <View style={[styles.segment, { backgroundColor: theme.bgPressed }]}>
        {(['login', 'register'] as const).map((m) => {
          const active = mode === m;
          return (
            <Pressable
              key={m}
              style={[styles.segmentButton, active && { backgroundColor: theme.bg }]}
              onPress={() => {
                Haptics.selectionAsync();
                setMode(m);
                setError(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={m === 'login' ? 'Sign in' : 'Create account'}
            >
              <Text style={[styles.segmentText, { color: active ? theme.text : theme.textMuted }]}>
                {m === 'login' ? 'Sign in' : 'Create account'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <InputRow
        icon="mail-outline"
        placeholder="Email"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        value={emailDraft}
        onChangeText={setEmailDraft}
      />
      <Separator />
      <InputRow
        icon="lock-closed-outline"
        placeholder={`Password (${MIN_PASSWORD}+ characters)`}
        secure
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        textContentType={mode === 'register' ? 'newPassword' : 'password'}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
      />
      <Separator />
      <InputRow
        icon="server-outline"
        placeholder="Server URL"
        keyboardType="url"
        value={serverDraft}
        onChangeText={setServerDraft}
        onEndEditing={() => setBaseUrl(serverDraft)}
        onSubmitEditing={() => setBaseUrl(serverDraft)}
      />
      {note.text ? (
        <View style={styles.serverNote}>
          <Icon name={note.icon} size={14} color={note.color} />
          <Text style={[styles.serverNoteText, { color: note.color }]}>{note.text}</Text>
        </View>
      ) : null}
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      <PrimaryButton
        label={mode === 'login' ? 'Sign in' : 'Create account'}
        busy={busy}
        disabled={!emailDraft || !password}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { paddingTop: 10 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  bannerText: { flex: 1, fontSize: 13 },
  segment: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    marginHorizontal: 12,
    marginBottom: 6,
  },
  segmentButton: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  segmentText: { fontSize: 14, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 14,
    paddingRight: 4,
    minHeight: 50,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  eye: { width: 36, height: 36 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 48 },
  serverNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 48,
    marginTop: 2,
  },
  serverNoteText: { fontSize: 12 },
  hint: { fontSize: 12, marginHorizontal: 14, marginTop: 8 },
  error: { fontSize: 13, marginHorizontal: 14, marginTop: 8 },
  primaryButton: {
    borderRadius: 24,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    margin: 12,
  },
  primaryText: { fontWeight: '600', fontSize: 16 },
});

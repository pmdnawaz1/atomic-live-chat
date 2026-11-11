import { Alert, Linking } from 'react-native';
import { probe, probeFail } from '../logging/probes';
import * as Notifications from 'expo-notifications';

let handlerInstalled = false;

/**
 * Local notifications only — no push infrastructure, no server. Used for
 * "model download complete" and "response ready while backgrounded".
 */

/** Installs the foreground handler exactly once (idempotent, never throws). */
function ensureHandler(): void {
  if (handlerInstalled) return;
  try {
    Notifications.setNotificationHandler({
      // Shape drifts across SDK versions; keep it untyped so a
      // notification-API rename can't break the build. Both the legacy
      // `shouldShowAlert` and the current banner/list keys are set: some SDK
      // versions need one, some the other.
      handleNotification: (async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      })) as never,
    });
    handlerInstalled = true;
  } catch {
    // Notifications are a courtesy — never let them break chat. Left
    // uninstalled so the next call retries.
  }
}

/**
 * Current permission state, prompting when the OS still allows it. Checked on
 * every call — never latched — so granting access in Settings takes effect on
 * the next notification instead of staying dark forever after one denial.
 */
async function ensurePermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (current.canAskAgain === false) return false;
    const next = await Notifications.requestPermissionsAsync();
    return next.granted === true;
  } catch {
    return false;
  }
}

export type NotifyOutcome = 'scheduled' | 'denied' | 'unavailable';

export async function notifyNow(title: string, body: string): Promise<NotifyOutcome> {
  try {
    ensureHandler();
    if (!(await ensurePermission())) {
      probe('notify.sent', false, 'denied');
      return 'denied';
    }
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    } as never);
    probe('notify.sent', true, title.slice(0, 60));
    return 'scheduled';
  } catch (e) {
    probeFail('notify.sent', e);
    return 'unavailable';
  }
}

/**
 * Tells the user why alerts never arrive and offers a way out. Callers show
 * this when `notifyNow` reports `denied` — the old silent swallow left users
 * never learning alerts were blocked.
 */
export function showNotificationRationale(): void {
  Alert.alert(
    'Notifications are off',
    'This app only uses on-device reminders (model downloads, finished replies) — nothing leaves the phone. Turn notifications on in Settings to receive them.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void Linking.openSettings().catch(() => undefined) },
    ]
  );
}

let rationaleShownThisSession = false;

/**
 * Prod entry point: schedules the notification, and the first time per app
 * session the OS reports `denied`, explains why with the rationale alert.
 * The once-per-session guard keeps a permanently-denied device from nagging
 * on every download and every backgrounded reply.
 */
export async function notifyNowThenRationale(title: string, body: string): Promise<NotifyOutcome> {
  const outcome = await notifyNow(title, body);
  if (outcome === 'denied' && !rationaleShownThisSession) {
    rationaleShownThisSession = true;
    showNotificationRationale();
  }
  return outcome;
}

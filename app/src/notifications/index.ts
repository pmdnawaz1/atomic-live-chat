import * as Notifications from 'expo-notifications';

let configured = false;

/**
 * Local notifications only — no push infrastructure, no server. Used for
 * "model download complete" and "response ready while backgrounded".
 */
export async function ensureNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  try {
    Notifications.setNotificationHandler({
      // Shape drifts across SDK versions; keep it minimal and untyped so a
      // notification-API rename can't break the build.
      handleNotification: (async () => ({ shouldShowBanner: true })) as never,
    });
    await Notifications.requestPermissionsAsync();
  } catch {
    // Notifications are a courtesy — never let them break chat.
  }
}

export async function notifyNow(title: string, body: string): Promise<void> {
  try {
    await ensureNotifications();
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    } as never);
  } catch {
    // Ignore — see above.
  }
}

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  Linking: { openSettings: jest.fn(async () => undefined) },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
}));

import { Alert, Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import { notifyNow, notifyNowThenRationale, showNotificationRationale } from './index';

interface PermissionStub {
  granted: boolean;
  canAskAgain: boolean;
  status: string;
}
const alertMock = Alert.alert as unknown as jest.Mock<
  (
    title: string,
    message?: string,
    buttons?: { text: string; style?: string; onPress?: () => void }[]
  ) => void
>;
const openSettingsMock = Linking.openSettings as unknown as jest.Mock<() => Promise<void>>;
const expoMock = Notifications as unknown as {
  setNotificationHandler: jest.Mock<{
    (opts: { handleNotification: () => Promise<Record<string, boolean>> }): void;
  }>;
  getPermissionsAsync: jest.Mock<() => Promise<PermissionStub>>;
  requestPermissionsAsync: jest.Mock<() => Promise<PermissionStub>>;
  scheduleNotificationAsync: jest.Mock<() => Promise<string>>;
};

const granted = { granted: true, canAskAgain: true, status: 'granted' };
const undetermined = { granted: false, canAskAgain: true, status: 'undetermined' };
const denied = { granted: false, canAskAgain: false, status: 'denied' };

beforeEach(() => {
  alertMock.mockReset();
  expoMock.setNotificationHandler.mockReset();
  expoMock.getPermissionsAsync.mockReset().mockResolvedValue(granted);
  expoMock.requestPermissionsAsync.mockReset().mockResolvedValue(granted);
  expoMock.scheduleNotificationAsync.mockReset().mockResolvedValue('id');
});

describe('notifyNow', () => {
  it('schedules without re-prompting when already granted', async () => {
    expect(await notifyNow('t', 'b')).toBe('scheduled');
    expect(expoMock.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(expoMock.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it('prompts once when undetermined, then schedules on grant', async () => {
    expoMock.getPermissionsAsync.mockResolvedValue(undetermined);
    expect(await notifyNow('t', 'b')).toBe('scheduled');
    expect(expoMock.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('reports denied without scheduling when the user declines', async () => {
    expoMock.getPermissionsAsync.mockResolvedValue(undetermined);
    expoMock.requestPermissionsAsync.mockResolvedValue(denied);
    expect(await notifyNow('t', 'b')).toBe('denied');
    expect(expoMock.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('re-checks permission every call, so granting in Settings recovers', async () => {
    expoMock.getPermissionsAsync.mockResolvedValue(denied);
    expect(await notifyNow('t', 'b')).toBe('denied');
    // No latch: the next call sees the newly granted status and schedules.
    expoMock.getPermissionsAsync.mockResolvedValue(granted);
    expect(await notifyNow('t', 'b')).toBe('scheduled');
  });

  it('reports unavailable when scheduling throws', async () => {
    expoMock.scheduleNotificationAsync.mockRejectedValue(new Error('nope'));
    expect(await notifyNow('t', 'b')).toBe('unavailable');
  });

  it('installs a handler with every SDK-version key exactly once', async () => {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh installed-flag
    const freshExpo = require('expo-notifications') as typeof expoMock;
    freshExpo.getPermissionsAsync.mockResolvedValue(granted);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh installed-flag
    const fresh = require('./index') as typeof import('./index');
    await fresh.notifyNow('t', 'b');
    await fresh.notifyNow('t', 'b');
    expect(freshExpo.setNotificationHandler).toHaveBeenCalledTimes(1);
    const handle = freshExpo.setNotificationHandler.mock.calls[0]![0]
      .handleNotification as () => Promise<Record<string, boolean>>;
    expect(await handle()).toEqual({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
  });
});

describe('notifyNowThenRationale', () => {
  it('shows the rationale exactly once per session while denied', async () => {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh session flag
    const freshExpo = require('expo-notifications') as typeof expoMock;
    freshExpo.getPermissionsAsync.mockReset().mockResolvedValue(denied);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh alert mock
    const freshAlert = require('react-native').Alert.alert as jest.Mock<() => void>;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh session flag
    const fresh = require('./index') as typeof import('./index');
    expect(await fresh.notifyNowThenRationale('t', 'b')).toBe('denied');
    expect(await fresh.notifyNowThenRationale('t', 'b')).toBe('denied');
    expect(freshAlert).toHaveBeenCalledTimes(1);
  });

  it('never shows the rationale when notifications schedule', async () => {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh session flag
    const freshExpo = require('expo-notifications') as typeof expoMock;
    freshExpo.getPermissionsAsync.mockResolvedValue(granted);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- fresh session flag
    const fresh = require('./index') as typeof import('./index');
    expect(await fresh.notifyNowThenRationale('t', 'b')).toBe('scheduled');
    expect(alertMock).not.toHaveBeenCalled();
  });
});

describe('showNotificationRationale', () => {
  it('offers a settings link that opens OS settings', () => {
    showNotificationRationale();
    expect(alertMock).toHaveBeenCalledTimes(1);
    const buttons = alertMock.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    const settings = buttons.find((b) => b.text === 'Open Settings')!;
    expect(settings).toBeDefined();
    settings.onPress!();
    expect(openSettingsMock).toHaveBeenCalledTimes(1);
  });
});

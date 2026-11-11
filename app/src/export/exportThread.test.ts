import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
// No file/print/share functions: every export falls through to the clipboard.
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-print', () => ({}));
jest.mock('expo-sharing', () => ({}));

import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { exportThread } from './exportThread';
import type { ChatThread } from '../types';

const alertMock = Alert.alert as unknown as jest.Mock;
const setStringMock = Clipboard.setStringAsync as unknown as jest.Mock<
  (s: string) => Promise<void>
>;

function thread(): ChatThread {
  return {
    id: 't1',
    title: 'Hello',
    personaId: 'general',
    modelId: 'lfm2_5_1_2b',
    nodes: {
      u1: {
        id: 'u1',
        parentId: null,
        childIds: ['a1'],
        role: 'user',
        content: 'hi',
        createdAt: 1,
      },
      a1: {
        id: 'a1',
        parentId: 'u1',
        childIds: [],
        role: 'assistant',
        content: 'hello',
        createdAt: 2,
      },
    },
    rootIds: ['u1'],
    activeLeafId: 'a1',
    createdAt: 1,
    updatedAt: 2,
  };
}

beforeEach(() => {
  alertMock.mockClear();
  setStringMock.mockReset().mockResolvedValue(undefined);
});

describe('exportThread clipboard fallback', () => {
  it('copies markdown when file sharing is unavailable', async () => {
    await exportThread(thread(), 'md');
    expect(setStringMock).toHaveBeenCalledTimes(1);
    expect(String(setStringMock.mock.calls[0]![0])).toContain('# Hello');
    expect(alertMock).toHaveBeenCalledWith(
      'Export',
      'File sharing is unavailable — chat copied as Markdown instead.'
    );
  });

  it('includes attached file labels in the markdown', async () => {
    const t = thread();
    t.nodes['u1'] = {
      ...t.nodes['u1']!,
      attachment: { label: 'statement.pdf', kind: 'pdf', block: 'text' },
    };
    await exportThread(t, 'md');
    expect(String(setStringMock.mock.calls[0]![0])).toContain('_Attached: statement.pdf_');
  });

  it('reports unavailable when the clipboard write itself fails', async () => {
    setStringMock.mockRejectedValueOnce(new Error('no clipboard'));
    await exportThread(thread(), 'md');
    expect(alertMock).toHaveBeenCalledWith('Export', 'Export is unavailable on this device.');
  });
});

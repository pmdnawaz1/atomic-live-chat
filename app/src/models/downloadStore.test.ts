import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('./storage', () => ({
  deletePartialModelFiles: jest.fn(async () => 0),
  hasPartialModelFiles: jest.fn(async () => false),
}));

import { cancelModelDownload, downloadBlocksDelete, useDownloadStore } from './downloadStore';
import { deletePartialModelFiles, hasPartialModelFiles } from './storage';

const deletePartialMock = deletePartialModelFiles as unknown as jest.Mock<
  (config: unknown) => Promise<number>
>;
const hasPartialMock = hasPartialModelFiles as unknown as jest.Mock<
  (config: unknown) => Promise<boolean>
>;

beforeEach(() => {
  useDownloadStore.setState({ progress: {}, paused: {} });
  deletePartialMock.mockReset().mockResolvedValue(0);
  hasPartialMock.mockReset().mockResolvedValue(false);
});

describe('downloadBlocksDelete', () => {
  it('blocks while an unfinished download is on record', () => {
    expect(downloadBlocksDelete(0.4, false)).toBe(true);
    expect(downloadBlocksDelete(0, false)).toBe(true);
  });
  it('allows delete once finished or never started', () => {
    expect(downloadBlocksDelete(1, false)).toBe(false);
    expect(downloadBlocksDelete(undefined, false)).toBe(false);
    expect(downloadBlocksDelete(0.4, true)).toBe(false);
  });
});

describe('cancelModelDownload', () => {
  it('pauses, reaps partials until none remain, and resets progress', async () => {
    // First pass leaves a straggler (abort still landing), second pass is clean.
    hasPartialMock.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    deletePartialMock.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
    useDownloadStore.getState().setProgress('lfm2_5_1_2b', 0.5);

    const removed = await cancelModelDownload('lfm2_5_1_2b', { mock: 'config' });

    expect(removed).toBe(2);
    expect(deletePartialMock).toHaveBeenCalledTimes(2);
    expect(useDownloadStore.getState().paused['lfm2_5_1_2b']).toBe(true);
    expect(useDownloadStore.getState().progress['lfm2_5_1_2b']).toBe(0);
  });

  it('stops reaping after the deadline instead of looping forever', async () => {
    hasPartialMock.mockResolvedValue(true);
    deletePartialMock.mockResolvedValue(0);
    const removed = await cancelModelDownload('lfm2_5_1_2b', { mock: 'config' });
    expect(removed).toBe(0);
    expect(deletePartialMock.mock.calls.length).toBeGreaterThan(1);
  }, 15000);
});

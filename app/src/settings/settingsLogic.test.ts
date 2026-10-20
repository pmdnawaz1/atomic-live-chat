import { describe, expect, it } from '@jest/globals';
import { backupResultAlert, getKeyDraft, resolveFieldLabel, setKeyDraft } from './settingsLogic';

describe('per-provider key drafts', () => {
  it('keeps drafts isolated per provider (no Brave→Tavily leak)', () => {
    let drafts = setKeyDraft({}, 'brave', 'brv-secret');
    expect(getKeyDraft(drafts, 'brave')).toBe('brv-secret');
    expect(getKeyDraft(drafts, 'tavily')).toBe('');
    drafts = setKeyDraft(drafts, 'tavily', 'tv-secret');
    expect(getKeyDraft(drafts, 'brave')).toBe('brv-secret');
    expect(getKeyDraft(drafts, 'tavily')).toBe('tv-secret');
  });

  it('drops the entry when cleared', () => {
    const drafts = setKeyDraft({ brave: 'x' }, 'brave', '');
    expect(drafts).toEqual({});
    expect(getKeyDraft(drafts, 'brave')).toBe('');
  });
});

describe('backupResultAlert', () => {
  it("confirms the 'saved' path", () => {
    expect(backupResultAlert('saved', 3)).toEqual({
      title: 'Backup saved',
      body: expect.stringContaining('3 chats'),
    });
  });

  it("confirms the 'shared' path instead of succeeding silently", () => {
    const alert = backupResultAlert('shared', 1);
    expect(alert?.title).toBe('Backup shared');
    expect(alert?.body).toContain('1 chat,');
  });

  it("stays silent on 'cancelled'", () => {
    expect(backupResultAlert('cancelled', 2)).toBeNull();
  });
});

describe('resolveFieldLabel', () => {
  it('prefers the explicit label, falls back to the placeholder', () => {
    expect(resolveFieldLabel('Brave API key', 'Paste key')).toBe('Brave API key');
    expect(resolveFieldLabel(undefined, 'Paste key')).toBe('Paste key');
    expect(resolveFieldLabel('  ', 'Paste key')).toBe('Paste key');
  });
});

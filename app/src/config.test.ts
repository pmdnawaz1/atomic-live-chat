import { describe, expect, it } from '@jest/globals';
import { isContactConfigured, isPrivacyPolicyConfigured, websiteLinks } from './config';

describe('isPrivacyPolicyConfigured', () => {
  it('rejects the your-domain.com placeholder', () => {
    expect(isPrivacyPolicyConfigured('https://your-domain.com/privacy/')).toBe(false);
  });

  it('accepts a real deployed URL and rejects non-URLs', () => {
    expect(isPrivacyPolicyConfigured('https://example.com/privacy/')).toBe(true);
    expect(isPrivacyPolicyConfigured('not a url')).toBe(false);
    expect(isPrivacyPolicyConfigured('')).toBe(false);
  });
});

describe('isContactConfigured', () => {
  it('rejects the placeholder inbox', () => {
    expect(isContactConfigured('hello@your-domain.com')).toBe(false);
  });

  it('accepts a real address and rejects non-addresses', () => {
    expect(isContactConfigured('support@example.com')).toBe(true);
    expect(isContactConfigured('not an address')).toBe(false);
    expect(isContactConfigured('')).toBe(false);
  });
});

describe('websiteLinks', () => {
  it('hides unset links and preserves a hosting subpath', () => {
    expect(websiteLinks()).toEqual({ website: '', privacy: '' });
    expect(websiteLinks('https://site.test/app')).toEqual({
      website: 'https://site.test/app/',
      privacy: 'https://site.test/app/privacy/',
    });
  });
  it('allows an independently hosted policy', () => {
    expect(websiteLinks(undefined, 'https://policy.test/legal').privacy).toBe(
      'https://policy.test/legal'
    );
  });
  it.each([
    'http://site.test',
    'javascript:alert(1)',
    'https://user:pass@site.test',
    'https://',
    'https://your-domain.com',
  ])('rejects unsafe or placeholder URLs: %s', (url) => {
    expect(websiteLinks(url, url)).toEqual({ website: '', privacy: '' });
  });
  it('does not replace an invalid override with a guessed policy', () => {
    expect(websiteLinks('https://site.test/', 'bad').privacy).toBe('');
  });
});

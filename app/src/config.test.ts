import { describe, expect, it } from '@jest/globals';
import {
  CONTACT_EMAIL,
  isContactConfigured,
  isPrivacyPolicyConfigured,
  PRIVACY_POLICY_URL,
} from './config';

describe('isPrivacyPolicyConfigured', () => {
  it('rejects the your-domain.com placeholder', () => {
    expect(isPrivacyPolicyConfigured('https://your-domain.com/privacy/')).toBe(false);
    expect(isPrivacyPolicyConfigured(PRIVACY_POLICY_URL)).toBe(false);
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
    expect(isContactConfigured(CONTACT_EMAIL)).toBe(false);
  });

  it('accepts a real address and rejects non-addresses', () => {
    expect(isContactConfigured('support@example.com')).toBe(true);
    expect(isContactConfigured('not an address')).toBe(false);
    expect(isContactConfigured('')).toBe(false);
  });
});

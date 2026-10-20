/**
 * Public web addresses the app links to. Google Play requires the privacy
 * policy to be reachable from inside the app as well as from the store
 * listing. Set this to the deployed website (see website/README.md).
 */
export const PRIVACY_POLICY_URL = 'https://your-domain.com/privacy/';

/** True once PRIVACY_POLICY_URL points at a real, deployed policy page. */
export function isPrivacyPolicyConfigured(url: string = PRIVACY_POLICY_URL): boolean {
  if (!/^https?:\/\/\S+$/.test(url.trim())) return false;
  return !url.includes('your-domain.com');
}

/**
 * Support inbox behind Settings → Send feedback (docs/marketing.md §8
 * promises the link). Set to the real address before release; until then
 * the row stays hidden rather than opening a dead draft.
 */
export const CONTACT_EMAIL = 'hello@your-domain.com';

/** True once CONTACT_EMAIL is a real address (not the placeholder). */
export function isContactConfigured(email: string = CONTACT_EMAIL): boolean {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return false;
  return !email.includes('your-domain.com');
}

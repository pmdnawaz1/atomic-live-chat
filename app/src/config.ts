// Expo inlines public variables into the bundle. Use direct property access.
function publicUrl(value?: string): string {
  const raw = value?.trim();
  if (!raw || !/^https:\/\//i.test(raw) || /[\s\\]/.test(raw)) return '';
  try {
    const url = new URL(raw);
    if (url.username || url.password || /(^|\.)your-domain\.com$/i.test(url.hostname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

export function websiteLinks(site?: string, policy?: string) {
  const base = publicUrl(site);
  const website = base && !/[?#]/.test(base) ? base.replace(/\/+$/, '') + '/' : '';
  const privacy = policy?.trim() ? publicUrl(policy) : website ? website + 'privacy/' : '';
  return { website, privacy };
}

export const { website: WEBSITE_URL, privacy: PRIVACY_POLICY_URL } = websiteLinks(
  process.env.EXPO_PUBLIC_WEBSITE_URL,
  process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL
);
export const CONTACT_EMAIL = process.env.EXPO_PUBLIC_CONTACT_EMAIL?.trim() ?? '';

export function isPrivacyPolicyConfigured(url: string = PRIVACY_POLICY_URL): boolean {
  return Boolean(publicUrl(url));
}

export function isContactConfigured(email: string = CONTACT_EMAIL): boolean {
  return /^[^\s@?#&%]+@[^\s@?#&%]+\.[^\s@?#&%]+$/.test(email) && !/@your-domain\.com$/i.test(email);
}

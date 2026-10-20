import { assertNoApiKeys, type MemoryRow, type SyncableSettings, type ThreadRow } from './payload';

/**
 * Thin typed client for server/API_CONTRACT.md. Auth-token refresh and retry
 * live in the sync engine; every function here takes an explicit access token
 * (or none for the public share endpoints) and an injectable fetch so tests
 * can stub the network.
 */

export type FetchFn = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<{ status: number; json(): Promise<unknown>; text(): Promise<string> }>;

const defaultFetch: FetchFn = (input, init) =>
  fetch(input, init).then((res) => ({
    status: res.status,
    json: () => res.json() as Promise<unknown>,
    text: () => res.text(),
  }));

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface AuthResult {
  user: { id: string; email: string; createdAt: string };
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface RefreshResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface PullResult {
  settings: { payload: Record<string, unknown>; updatedAt: string } | null;
  memoryNotes: MemoryRow[];
  threads: ThreadRow[];
  serverTime: string;
}

function base(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function authHeaders(accessToken?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
  return headers;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

async function parseError(status: number, res: { json(): Promise<unknown> }): Promise<ApiError> {
  try {
    const body = await res.json();
    if (isRecord(body) && isRecord(body['error'])) {
      const err = body['error'] as Record<string, unknown>;
      return new ApiError(
        status,
        typeof err['code'] === 'string' ? err['code'] : 'INTERNAL',
        typeof err['message'] === 'string' ? err['message'] : 'Request failed'
      );
    }
  } catch {
    // Fall through to the generic error below.
  }
  return new ApiError(status, 'INTERNAL', `Request failed with status ${status}`);
}

async function request<T>(
  fetchFn: FetchFn,
  method: string,
  url: string,
  body: unknown,
  accessToken?: string
): Promise<T> {
  if (body !== undefined) assertNoApiKeys(body, `${method} ${url}`);
  const res = await fetchFn(url, {
    method,
    headers: authHeaders(accessToken),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status < 200 || res.status >= 300) throw await parseError(res.status, res);
  return (await res.json()) as T;
}

function pickAuthResult(v: unknown): AuthResult {
  if (!isRecord(v) || !isRecord(v['user'])) throw new ApiError(500, 'INTERNAL', 'Bad auth payload');
  const user = v['user'] as Record<string, unknown>;
  if (
    typeof user['id'] !== 'string' ||
    typeof user['email'] !== 'string' ||
    typeof v['accessToken'] !== 'string' ||
    typeof v['refreshToken'] !== 'string' ||
    typeof v['refreshExpiresAt'] !== 'string'
  ) {
    throw new ApiError(500, 'INTERNAL', 'Bad auth payload');
  }
  return {
    user: { id: user['id'], email: user['email'], createdAt: String(user['createdAt'] ?? '') },
    accessToken: v['accessToken'],
    refreshToken: v['refreshToken'],
    refreshExpiresAt: v['refreshExpiresAt'],
  };
}

export async function apiRegister(
  baseUrl: string,
  email: string,
  password: string,
  fetchFn: FetchFn = defaultFetch
): Promise<AuthResult> {
  const raw = await request<unknown>(fetchFn, 'POST', `${base(baseUrl)}/v1/auth/register`, {
    email,
    password,
  });
  return pickAuthResult(raw);
}

export async function apiLogin(
  baseUrl: string,
  email: string,
  password: string,
  fetchFn: FetchFn = defaultFetch
): Promise<AuthResult> {
  const raw = await request<unknown>(fetchFn, 'POST', `${base(baseUrl)}/v1/auth/login`, {
    email,
    password,
  });
  return pickAuthResult(raw);
}

export async function apiRefresh(
  baseUrl: string,
  refreshToken: string,
  fetchFn: FetchFn = defaultFetch
): Promise<RefreshResult> {
  const raw = await request<unknown>(fetchFn, 'POST', `${base(baseUrl)}/v1/auth/refresh`, {
    refreshToken,
  });
  if (
    !isRecord(raw) ||
    typeof raw['accessToken'] !== 'string' ||
    typeof raw['refreshToken'] !== 'string' ||
    typeof raw['refreshExpiresAt'] !== 'string'
  ) {
    throw new ApiError(500, 'INTERNAL', 'Bad refresh payload');
  }
  return {
    accessToken: raw['accessToken'],
    refreshToken: raw['refreshToken'],
    refreshExpiresAt: raw['refreshExpiresAt'],
  };
}

export async function apiLogout(
  baseUrl: string,
  refreshToken: string,
  fetchFn: FetchFn = defaultFetch
): Promise<void> {
  await request<unknown>(fetchFn, 'POST', `${base(baseUrl)}/v1/auth/logout`, { refreshToken });
}

export async function apiChangePassword(
  baseUrl: string,
  accessToken: string,
  currentPassword: string,
  newPassword: string,
  fetchFn: FetchFn = defaultFetch
): Promise<AuthResult> {
  const raw = await request<unknown>(
    fetchFn,
    'POST',
    `${base(baseUrl)}/v1/auth/password`,
    { currentPassword, newPassword },
    accessToken
  );
  return pickAuthResult(raw);
}

export async function apiDeleteAccount(
  baseUrl: string,
  accessToken: string,
  fetchFn: FetchFn = defaultFetch
): Promise<string> {
  const raw = await request<unknown>(
    fetchFn,
    'DELETE',
    `${base(baseUrl)}/v1/account`,
    undefined,
    accessToken
  );
  return isRecord(raw) && typeof raw['purgedAt'] === 'string' ? raw['purgedAt'] : '';
}

export async function apiPushSettings(
  baseUrl: string,
  accessToken: string,
  payload: SyncableSettings,
  updatedAt: string,
  fetchFn: FetchFn = defaultFetch
): Promise<{ payload: Record<string, unknown>; updatedAt: string; serverTime: string }> {
  const raw = await request<unknown>(
    fetchFn,
    'PUT',
    `${base(baseUrl)}/v1/sync/settings`,
    { payload, updatedAt },
    accessToken
  );
  if (!isRecord(raw) || !isRecord(raw['settings']) || typeof raw['serverTime'] !== 'string') {
    throw new ApiError(500, 'INTERNAL', 'Bad settings push payload');
  }
  const settings = raw['settings'] as Record<string, unknown>;
  return {
    payload: isRecord(settings['payload']) ? settings['payload'] : {},
    updatedAt: typeof settings['updatedAt'] === 'string' ? settings['updatedAt'] : updatedAt,
    serverTime: raw['serverTime'],
  };
}

export interface PushResultRow {
  id: string;
  updatedAt: string;
  /** False when the server row was newer and won LWW. */
  applied: boolean;
}

export interface PushResult {
  results: PushResultRow[];
  serverTime: string;
}

/** Parse per-row push results; malformed entries are dropped, never trusted. */
function pickPushResult(raw: unknown): PushResult {
  const serverTime =
    isRecord(raw) && typeof raw['serverTime'] === 'string' ? raw['serverTime'] : '';
  const results: PushResultRow[] = [];
  if (isRecord(raw) && Array.isArray(raw['results'])) {
    for (const item of raw['results']) {
      if (
        isRecord(item) &&
        typeof item['id'] === 'string' &&
        typeof item['updatedAt'] === 'string' &&
        typeof item['applied'] === 'boolean'
      ) {
        results.push({ id: item['id'], updatedAt: item['updatedAt'], applied: item['applied'] });
      }
    }
  }
  return { results, serverTime };
}

export async function apiPushThreads(
  baseUrl: string,
  accessToken: string,
  threads: ThreadRow[],
  fetchFn: FetchFn = defaultFetch
): Promise<PushResult> {
  const raw = await request<unknown>(
    fetchFn,
    'PUT',
    `${base(baseUrl)}/v1/sync/threads`,
    { threads },
    accessToken
  );
  return pickPushResult(raw);
}

export async function apiPushMemory(
  baseUrl: string,
  accessToken: string,
  notes: MemoryRow[],
  fetchFn: FetchFn = defaultFetch
): Promise<PushResult> {
  const raw = await request<unknown>(
    fetchFn,
    'PUT',
    `${base(baseUrl)}/v1/sync/memory`,
    { notes },
    accessToken
  );
  return pickPushResult(raw);
}

export async function apiPull(
  baseUrl: string,
  accessToken: string,
  since: string | null,
  fetchFn: FetchFn = defaultFetch
): Promise<PullResult> {
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  const res = await fetchFn(`${base(baseUrl)}/v1/sync/pull${query}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  if (res.status < 200 || res.status >= 300) throw await parseError(res.status, res);
  const raw = (await res.json()) as unknown;
  if (!isRecord(raw) || !Array.isArray(raw['threads']) || !Array.isArray(raw['memoryNotes'])) {
    throw new ApiError(500, 'INTERNAL', 'Bad pull payload');
  }
  return {
    settings: isRecord(raw['settings'])
      ? {
          payload: isRecord((raw['settings'] as Record<string, unknown>)['payload'])
            ? ((raw['settings'] as Record<string, unknown>)['payload'] as Record<string, unknown>)
            : {},
          updatedAt: String((raw['settings'] as Record<string, unknown>)['updatedAt'] ?? ''),
        }
      : null,
    memoryNotes: raw['memoryNotes'] as MemoryRow[],
    threads: raw['threads'] as ThreadRow[],
    serverTime:
      typeof raw['serverTime'] === 'string' ? raw['serverTime'] : new Date().toISOString(),
  };
}

export interface ShareResolve {
  token: string;
  snapshotMd: string;
  thread: unknown;
  createdAt: string;
}

export async function apiCreateShare(
  baseUrl: string,
  accessToken: string,
  threadId: string,
  fetchFn: FetchFn = defaultFetch
): Promise<{ token: string; url: string }> {
  const raw = await request<unknown>(
    fetchFn,
    'POST',
    `${base(baseUrl)}/v1/share`,
    { threadId },
    accessToken
  );
  if (!isRecord(raw) || typeof raw['token'] !== 'string' || typeof raw['url'] !== 'string') {
    throw new ApiError(500, 'INTERNAL', 'Bad share payload');
  }
  return { token: raw['token'], url: raw['url'] };
}

export async function apiResolveShare(
  baseUrl: string,
  token: string,
  fetchFn: FetchFn = defaultFetch
): Promise<ShareResolve> {
  const res = await fetchFn(`${base(baseUrl)}/v1/share/${encodeURIComponent(token)}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.status < 200 || res.status >= 300) throw await parseError(res.status, res);
  const raw = (await res.json()) as unknown;
  if (!isRecord(raw) || typeof raw['token'] !== 'string') {
    throw new ApiError(500, 'INTERNAL', 'Bad share payload');
  }
  return {
    token: raw['token'],
    snapshotMd: typeof raw['snapshotMd'] === 'string' ? raw['snapshotMd'] : '',
    thread: raw['thread'],
    createdAt: String(raw['createdAt'] ?? ''),
  };
}

export async function apiRevokeShare(
  baseUrl: string,
  accessToken: string,
  token: string,
  fetchFn: FetchFn = defaultFetch
): Promise<void> {
  await request<unknown>(
    fetchFn,
    'DELETE',
    `${base(baseUrl)}/v1/share/${encodeURIComponent(token)}`,
    undefined,
    accessToken
  );
}

export interface ShareListItem {
  token: string;
  url: string;
  threadId: string | null;
  createdAt: string;
}

export async function apiListShares(
  baseUrl: string,
  accessToken: string,
  fetchFn: FetchFn = defaultFetch
): Promise<ShareListItem[]> {
  const res = await fetchFn(`${base(baseUrl)}/v1/share`, {
    method: 'GET',
    headers: authHeaders(accessToken),
  });
  if (res.status < 200 || res.status >= 300) throw await parseError(res.status, res);
  const raw = (await res.json()) as unknown;
  if (!isRecord(raw) || !Array.isArray(raw['shares'])) {
    throw new ApiError(500, 'INTERNAL', 'Bad share list payload');
  }
  const out: ShareListItem[] = [];
  for (const item of raw['shares']) {
    if (
      isRecord(item) &&
      typeof item['token'] === 'string' &&
      typeof item['url'] === 'string' &&
      typeof item['createdAt'] === 'string'
    ) {
      out.push({
        token: item['token'],
        url: item['url'],
        threadId: typeof item['threadId'] === 'string' ? item['threadId'] : null,
        createdAt: item['createdAt'],
      });
    }
  }
  return out;
}

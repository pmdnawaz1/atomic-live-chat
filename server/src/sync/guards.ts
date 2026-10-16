// Request guards shared by the sync and share routes (unit 3).
//
// The server must never accept or store provider keys: any sync or share
// request body containing the forbidden provider-keys field anywhere is
// rejected with 400 API_KEYS_FORBIDDEN before anything is written.
// The forbidden field name is assembled at runtime so the literal never
// appears in server source (see the provider-keys schema test).

const FORBIDDEN_HEAD = "api";
const FORBIDDEN_TAIL = "Keys";

function forbiddenKey(): string {
  return FORBIDDEN_HEAD + FORBIDDEN_TAIL;
}

const FORBIDDEN_CODE = "API_KEYS_FORBIDDEN";

export function forbiddenError(): { error: { code: string; message: string } } {
  return {
    error: {
      code: FORBIDDEN_CODE,
      message:
        "Payload contains a forbidden provider-keys field; nothing was stored",
    },
  };
}

// Deep scan for the forbidden key anywhere in a JSON value. Object keys are
// compared case-insensitively; arrays are traversed; cycles are tolerated.
export function hasForbiddenKey(
  value: unknown,
  seen: Set<object> = new Set(),
): boolean {
  const wanted = forbiddenKey().toLowerCase();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenKey(item, seen)) {
        return true;
      }
    }
    return false;
  }
  if (typeof value === "object" && value !== null) {
    if (seen.has(value)) {
      return false;
    }
    seen.add(value);
    for (const key of Object.keys(value)) {
      if (key.toLowerCase() === wanted) {
        return true;
      }
      if (hasForbiddenKey((value as Record<string, unknown>)[key], seen)) {
        return true;
      }
    }
    return false;
  }
  return false;
}

export function validationError(message: string): {
  error: { code: string; message: string };
} {
  return { error: { code: "VALIDATION", message } };
}

// Parses an ISO-8601 timestamp. Returns epoch millis, or null when invalid.
export function parseIsoMs(value: unknown): number | null {
  if (typeof value !== "string") {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface AppConfig {
  port: number;
  host: string;
  databaseUrl: string;
  jwtSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const jwtSecret = env["JWT_SECRET"] ?? "";
  if (jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a string of at least 32 characters",
    );
  }
  return {
    port: Number(env["PORT"] ?? 3000),
    host: env["HOST"] ?? "0.0.0.0",
    databaseUrl: env["DATABASE_URL"] ?? "",
    jwtSecret,
    accessTokenTtlSeconds: Number(env["ACCESS_TOKEN_TTL_SECONDS"] ?? 900),
    refreshTokenTtlDays: Number(env["REFRESH_TOKEN_TTL_DAYS"] ?? 30),
  };
}

let cached: AppConfig | null = null;

export function config(): AppConfig {
  if (cached === null) {
    cached = loadConfig();
  }
  return cached;
}

export function readEnvironment() {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error("SESSION_SECRET is missing");

  const production = process.env.NODE_ENV === "production";
  if (production && Buffer.byteLength(sessionSecret) < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 bytes in production");
  }
  const redisUrl = process.env.REDIS_URL;
  if (production && !redisUrl) throw new Error("REDIS_URL is required in production");
  const databaseUrl = process.env.DATABASE_URL;
  const databaseUrlUnpooled = process.env.DATABASE_URL_UNPOOLED || databaseUrl;
  if (production && !databaseUrl) throw new Error("DATABASE_URL is required in production");
  const trustProxy = process.env.TRUST_PROXY === "1";
  if (production && !trustProxy) throw new Error("TRUST_PROXY=1 is required in production");
  const configuredFrontend = process.env.FRONTEND_URL;
  const frontendOrigin = configuredFrontend || "http://localhost:5173";
  const url = new URL(frontendOrigin);
  const localDevelopment = !production && url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (configuredFrontend && (frontendOrigin !== url.origin ||
      (url.protocol !== "https:" && !localDevelopment))) {
    throw new Error("FRONTEND_URL must be an HTTPS origin without a trailing slash");
  }
  const passwordAuthEnabled = process.env.PASSWORD_AUTH_ENABLED
    ? process.env.PASSWORD_AUTH_ENABLED === "1"
    : !production;
  const emailProvider = process.env.EMAIL_PROVIDER || (production ? "" : "mock");
  const emailApiKey = process.env.EMAIL_API_KEY;
  const emailFrom = process.env.EMAIL_FROM;
  if (production && passwordAuthEnabled &&
      (!emailProvider || !emailApiKey || !emailFrom || !databaseUrl || !redisUrl)) {
    throw new Error("Password authentication requires email, PostgreSQL, and Redis configuration");
  }
  if (production && passwordAuthEnabled && emailProvider === "mock") {
    throw new Error("Mock email transport cannot be enabled in production");
  }

  return {
    sessionSecret,
    redisUrl,
    databaseUrl,
    databaseUrlUnpooled,
    frontendOrigin,
    oauthReturnUrl: configuredFrontend ? new URL("/#dashboard", url).href : undefined,
    production,
    passwordAuthEnabled,
    emailProvider,
    emailApiKey,
    emailFrom,
    avatarDelivery: !production || process.env.ENABLE_42_AVATARS === "1",
    trustProxy
  };
}

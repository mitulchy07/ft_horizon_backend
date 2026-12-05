export function readEnvironment() {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error("SESSION_SECRET is missing");

  const production = process.env.NODE_ENV === "production";
  const redisUrl = process.env.REDIS_URL;
  if (production && !redisUrl) throw new Error("REDIS_URL is required in production");
  const configuredFrontend = process.env.FRONTEND_URL;
  const frontendOrigin = configuredFrontend || "http://localhost:5173";
  const url = new URL(frontendOrigin);
  const localDevelopment = !production && url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (configuredFrontend && (frontendOrigin !== url.origin ||
      (url.protocol !== "https:" && !localDevelopment))) {
    throw new Error("FRONTEND_URL must be an HTTPS origin without a trailing slash");
  }

  return {
    sessionSecret,
    redisUrl,
    frontendOrigin,
    oauthReturnUrl: configuredFrontend ? new URL("/#dashboard", url).href : undefined,
    production,
    avatarDelivery: !production || process.env.ENABLE_42_AVATARS === "1",
    trustProxy: process.env.TRUST_PROXY === "1"
  };
}

import { ApiError } from "../middleware/errors";
import { Router, type Request } from "express";
import { createHash, randomBytes } from "node:crypto";
import type { Client42 } from "../services/intra42";
import type { createOAuthState } from "../services/oauth-state";
import { redisUnavailable } from "../services/redis";
import type { Redis } from "../services/redis";
import type { Account, AccountStore } from "../services/accounts";
import { createCredentialRateLimit } from "../services/credential-rate-limit";
import { parseContact, parseCredentials, parseNewPassword, parseRegistration } from "../services/account-input";
import { hashPassword, needsPasswordRehash, verifyPassword } from "../services/passwords";
import type { EmailService } from "../services/email";
import { createAccountActionRateLimit } from "../services/account-action-rate-limit";
import { revokeAccountSessions, trackAccountSession, untrackAccountSession } from "../services/account-sessions";

const AUTHORIZE_URL = "https://api.intra.42.fr/oauth/authorize";
const dummyPasswordCredentials = hashPassword("horizon-login-timing-placeholder");
const registrationResponseFloorMs = 250;

async function normalizeRegistrationResponse(startedAt: number) {
  const remaining = registrationResponseFloorMs - (performance.now() - startedAt);
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
}

function oauthConfig() {
  const clientId = process.env.INTRA42_CLIENT_ID;
  const clientSecret = process.env.INTRA42_CLIENT_SECRET;
  const redirectUri = process.env.INTRA42_REDIRECT_URI;

  if (clientId && clientSecret && redirectUri) {
    return { clientId, clientSecret, redirectUri };
  }
}

function sessionUser(account: Account) {
  return {
    id: account.intraId ?? account.id,
    login: account.intraLogin ?? account.username,
    name: account.displayName,
    accountId: account.id,
    username: account.username,
    email: account.email,
    intraLogin: account.intraLogin,
    identityProvider: account.intraId === null ? "local" as const : "42" as const,
    verified42Role: account.verified42Role,
    authVersion: account.authVersion,
    authenticatedAt: Date.now()
  };
}

function publicSession(user: NonNullable<Request["session"]["user"]>) {
  return {
    id: user.id,
    login: user.login,
    name: user.name,
    accountId: user.accountId,
    username: user.username,
    email: user.email,
    intraLogin: user.intraLogin,
    identityProvider: user.identityProvider,
    verified42Role: user.verified42Role
  };
}

function sessionError(req: Request) {
  return new Promise<void>((resolve, reject) => {
    req.session.save(error => error ? reject(error) : resolve());
  });
}

function authenticateSession(req: Request, account: Account, redis?: Redis) {
  return new Promise<void>((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = sessionUser(account);
      void sessionError(req).then(() => trackAccountSession(redis, account.id, req.sessionID)).then(resolve, reject);
    });
  });
}

function duplicateAccount(error: unknown) {
  return error && typeof error === "object" && "code" in error && error.code === "23505";
}

function sameOrigin(req: Request) {
  return req.get("Origin") === req.app.get("frontend origin");
}

export function createAuthRouter(
  { fetch42 }: Client42,
  states: ReturnType<typeof createOAuthState>,
  redisBacked: boolean,
  accounts: AccountStore | undefined,
  redis: Redis | undefined,
  options: { passwordAuthEnabled: boolean; email: EmailService }
) {
  const router = Router();
  const storeError = (error: unknown) => redisBacked ? redisUnavailable() : error;
  const limitCredentials = createCredentialRateLimit(redis);
  const limitActions = createAccountActionRateLimit(redis);
  const passwordAuthUnavailable = (res: import("express").Response) =>
    res.status(503).json({ error: "Email and password authentication is unavailable" });
  const issueToken = async (account: Account, purpose: "verify_email" | "reset_password", language: string) => {
    if (!account.email) return;
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest();
    const lifetime = purpose === "verify_email" ? 24 * 60 * 60_000 : 30 * 60_000;
    await accounts?.replaceActionToken(account.id, purpose, tokenHash, new Date(Date.now() + lifetime));
    const delivery = purpose === "verify_email"
      ? options.email.sendVerification(account.email, token, language)
      : options.email.sendPasswordReset(account.email, token, language);
    void delivery.catch(() => {});
  };
  const requestLanguage = (req: Request) => {
    const language = req.get("accept-language")?.toLowerCase() ?? "";
    return language.startsWith("fr") ? "fr" : language.startsWith("ar") ? "ar" : "en";
  };
  router.post("/register", async (req, res) => {
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    const startedAt = performance.now();
    if (!sameOrigin(req)) {
      res.status(403).json({ error: "Origin is not allowed" });
      return;
    }
    if (!accounts) {
      res.status(503).json({ error: "Account storage is unavailable" });
      return;
    }
    const input = parseRegistration(req.body);
    if (!input) {
      res.status(400).json({ error: "Invalid registration details" });
      return;
    }

    await limitCredentials(req.ip ?? "unknown", input.email);
    const credentials = await hashPassword(input.password);
    try {
      const account = await accounts.createPasswordAccount({
        username: input.username,
        email: input.email,
        passwordSalt: credentials.salt,
        passwordHash: credentials.hash
      });
      try { await issueToken(account, "verify_email", requestLanguage(req)); } catch { /* Keep registration responses generic. */ }
      await normalizeRegistrationResponse(startedAt);
      res.status(202).json({ message: "Registration request received" });
    } catch (error) {
      if (duplicateAccount(error)) {
        await normalizeRegistrationResponse(startedAt);
        res.status(202).json({ message: "Registration request received" });
        return;
      }
      throw error;
    }
  });

  router.post("/login", async (req, res) => {
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    if (!sameOrigin(req)) {
      res.status(403).json({ error: "Origin is not allowed" });
      return;
    }
    if (!accounts) {
      res.status(503).json({ error: "Account storage is unavailable" });
      return;
    }
    const input = parseCredentials(req.body);
    if (!input) {
      res.status(400).json({ error: "Invalid login details" });
      return;
    }

    await limitCredentials(req.ip ?? "unknown", input.email);
    const account = await accounts.findByEmail(input.email);
    const hash = account?.passwordSalt && account.passwordHash
      ? { salt: account.passwordSalt, hash: account.passwordHash }
      : await dummyPasswordCredentials;
    const passwordMatches = await verifyPassword(input.password, hash.salt, hash.hash);
    const valid = Boolean(account?.passwordSalt && account.passwordHash && passwordMatches && account.emailVerifiedAt);
    if (!valid || !account) {
      res.status(401).json({ error: "Email or password is incorrect" });
      return;
    }

    if (account.passwordHash && needsPasswordRehash(account.passwordHash)) {
      const credentials = await hashPassword(input.password);
      await accounts.updatePasswordHash(account.id, credentials.salt, credentials.hash);
    }

    await authenticateSession(req, account, redis);
    res.json(publicSession(req.session.user!));
  });

  router.post("/verification/resend", async (req, res) => {
    const startedAt = performance.now();
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    if (!sameOrigin(req)) return res.status(403).json({ error: "Origin is not allowed" });
    const input = parseCredentials({ email: req.body?.email, password: "unused" });
    const email = input?.email ?? (typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "invalid@example.test");
    await limitActions("verify", req.ip ?? "unknown", email);
    if (input && accounts) {
      const account = await accounts.findByEmail(email);
      if (account?.passwordHash && !account.emailVerifiedAt) {
        try { await issueToken(account, "verify_email", requestLanguage(req)); } catch { /* Do not reveal account or provider state. */ }
      }
    }
    await normalizeRegistrationResponse(startedAt);
    res.status(202).json({ message: "If the account can be verified, instructions will be sent" });
  });

  router.post("/verification/confirm", async (req, res) => {
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    if (!sameOrigin(req)) return res.status(403).json({ error: "Origin is not allowed" });
    const token = req.body?.token;
    const accountId = typeof token === "string" && /^[a-f0-9]{64}$/.test(token)
      ? await accounts?.consumeVerificationToken(createHash("sha256").update(token).digest())
      : undefined;
    if (!accountId) return res.status(400).json({ error: "Verification link is invalid or expired" });
    res.json({ message: "Email address verified" });
  });

  router.post("/password/forgot", async (req, res) => {
    const startedAt = performance.now();
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    if (!sameOrigin(req)) return res.status(403).json({ error: "Origin is not allowed" });
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "invalid@example.test";
    await limitActions("reset", req.ip ?? "unknown", email);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 && accounts) {
      const account = await accounts.findByEmail(email);
      if (account?.passwordHash && account.emailVerifiedAt) {
        try { await issueToken(account, "reset_password", requestLanguage(req)); } catch { /* Avoid account enumeration through delivery errors. */ }
      }
    }
    await normalizeRegistrationResponse(startedAt);
    res.status(202).json({ message: "If the account can be recovered, instructions will be sent" });
  });

  router.post("/password/reset", async (req, res) => {
    if (!options.passwordAuthEnabled) return passwordAuthUnavailable(res);
    if (!sameOrigin(req)) return res.status(403).json({ error: "Origin is not allowed" });
    const password = parseNewPassword(req.body);
    if (!password) return res.status(400).json({ error: "Invalid password" });
    const token = req.body?.token;
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) || !accounts) {
      return res.status(400).json({ error: "Reset link is invalid or expired" });
    }
    await limitActions("reset", req.ip ?? "unknown", token);
    const credentials = await hashPassword(password);
    const accountId = await accounts.consumeResetToken(
      createHash("sha256").update(token).digest(), credentials.salt, credentials.hash
    );
    if (!accountId) return res.status(400).json({ error: "Reset link is invalid or expired" });
    await revokeAccountSessions(redis, accountId);
    res.json({ message: "Password reset successfully" });
  });

  // Start login with 42
  router.get("/42", async (req, res, next) => {
    const config = oauthConfig();

    if (!config) {
      res.status(500).json({
        error: "OAuth configuration is missing"
      });
      return;
    }

    const state = randomBytes(32).toString("hex");
    if (!await states.issue(req.sessionID, state)) {
      res.set("Retry-After", "60").status(429).json({ error: "Too many pending sign-ins" });
      return;
    }
    req.session.oauthState = state;

    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: "code",
      scope: "public",
      state
    });

    req.session.save(error => {
      if (error) {
        void states.consume(req.sessionID, state).catch(() => {});
        return next(storeError(error));
      }

      res.redirect(`${AUTHORIZE_URL}?${params}`);
    });
  });

  // 42 redirects here after authentication
  router.get("/42/callback", async (req, res, next) => {
    const { code, state, error: oauthError } = req.query;

    if (typeof state !== "string" || state !== req.session.oauthState ||
        !await states.consume(req.sessionID, state)) {
      res.status(400).json({ error: "Invalid OAuth callback" });
      return;
    }

    delete req.session.oauthState;
    await new Promise<void>((resolve, reject) => {
      req.session.save(error => error ? reject(storeError(error)) : resolve());
    });

    if (typeof oauthError === "string") {
      res.status(400).json({ error: "42 authorization was not completed" });
      return;
    }

    if (typeof code !== "string" || !code) {
      res.status(400).json({ error: "Invalid OAuth callback" });
      return;
    }

    const config = oauthConfig();
    if (!config) {
      res.status(500).json({ error: "OAuth configuration is missing" });
      return;
    }

    let user: {
      id: number; login: string; name: string;
      accountId?: number; username?: string; email?: string | null; intraLogin?: string | null;
    };
    try {
      const tokenResponse = await fetch42("/oauth/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          code
        })
      });

      if (!tokenResponse.ok) {
        throw new Error(`Token exchange: ${tokenResponse.status}`);
      }

      const token = await tokenResponse.json() as {
        access_token?: unknown;
      } | null;
      if (typeof token?.access_token !== "string" || !token.access_token) {
        throw new Error("Invalid 42 OAuth access token");
      }

      const userResponse = await fetch42("/v2/me", {
        headers: {
          Authorization: `Bearer ${token.access_token}`
        }
      });

      if (!userResponse.ok) {
        throw new Error(`42 profile: ${userResponse.status}`);
      }

      const profile = await userResponse.json() as {
        id?: unknown;
        login?: unknown;
        displayname?: unknown;
        "staff?"?: unknown;
        cursus_users?: unknown;
      } | null;
      if (typeof profile?.id !== "number" || !Number.isSafeInteger(profile.id) ||
          typeof profile.login !== "string" || !profile.login ||
          typeof profile.displayname !== "string") {
        throw new Error("Invalid 42 OAuth profile");
      }

      if (accounts) {
        const role = profile["staff?"] === true ? "staff" as const
          : Array.isArray(profile.cursus_users) && profile.cursus_users.length > 0 ? "student" as const
            : null;
        const account = await accounts.findByIntraId(profile.id) ?? await accounts.create42Account({
          id: profile.id,
          login: profile.login,
          name: profile.displayname,
          role
        });
        if (account.intraId !== null) await accounts.updateVerified42Role(profile.id, role);
        const refreshedAccount = await accounts.findByIntraId(profile.id) ?? account;
        user = sessionUser(refreshedAccount);
      } else {
        user = { id: profile.id, login: profile.login, name: profile.displayname };
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to authenticate with 42");
    }

    req.session.regenerate(error => {
      if (error) return next(storeError(error));

      req.session.user = user;
      req.session.save(error => {
        if (error) return next(storeError(error));
        const accountId = req.session.user?.accountId;
        void (accountId ? trackAccountSession(redis, accountId, req.sessionID) : Promise.resolve())
          .then(() => {
            const returnUrl: string | undefined = req.app.get("oauth return URL");
            res.redirect(returnUrl ?? `${req.baseUrl}/me`);
          }, trackingError => next(storeError(trackingError)));
      });
    });
  });

  router.use(async (req, res, next) => {
    const user = req.session.user;
    if (!user?.accountId || !accounts || req.path === "/logout") return next();
    try {
      const account = await accounts.findById(user.accountId);
      if (!account || user.authVersion !== account.authVersion) {
        req.session.destroy(() => {});
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      await trackAccountSession(redis, account.id, req.sessionID);
      next();
    } catch (error) { next(error); }
  });

  // Current authenticated student
  router.get("/me", (req, res) => {
    if (!req.session.user) {
      res.status(401).json({
        error: "Not authenticated"
      });
      return;
    }

    res.json(publicSession(req.session.user));
  });

  router.get("/profile", async (req, res) => {
    const accountId = req.session.user?.accountId;
    if (!accountId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    if (!accounts) {
      res.status(503).json({ error: "Account storage is unavailable" });
      return;
    }
    const account = await accounts.findById(accountId);
    if (!account) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    res.json({
      username: account.username,
      email: account.email,
      address: account.address,
      phone: account.phone,
      linked42Login: account.intraLogin
    });
  });

  router.patch("/profile", async (req, res) => {
    if (!sameOrigin(req)) {
      res.status(403).json({ error: "Origin is not allowed" });
      return;
    }
    const accountId = req.session.user?.accountId;
    if (!accountId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    if (!accounts) {
      res.status(503).json({ error: "Account storage is unavailable" });
      return;
    }
    const contact = parseContact(req.body);
    if (!contact) {
      res.status(400).json({ error: "Invalid profile details" });
      return;
    }
    const account = await accounts.updateContact(accountId, contact);
    if (!account) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    res.json({ address: account.address, phone: account.phone });
  });

  router.delete("/account", async (req, res, next) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: "Origin is not allowed" });
    const user = req.session.user;
    if (!user?.accountId || !accounts) return res.status(401).json({ error: "Not authenticated" });
    if (!user.authenticatedAt || Date.now() - user.authenticatedAt > 5 * 60_000) {
      return res.status(401).json({ error: "Sign in again before deleting your account" });
    }
    await accounts.deleteAccount(user.accountId);
    await revokeAccountSessions(redis, user.accountId);
    const { secure, sameSite, httpOnly, path } = req.session.cookie;
    req.session.destroy(error => {
      if (error) return next(storeError(error));
      res.clearCookie("connect.sid", { secure: secure === true, sameSite, httpOnly, path });
      res.status(204).end();
    });
  });

  // Logout
  router.post("/logout", async (req, res, next) => {
    if (!sameOrigin(req)) {
      res.status(403).json({ error: "Origin is not allowed" });
      return;
    }

    if (req.session.oauthState) await states.consume(req.sessionID, req.session.oauthState);
    const { secure, sameSite, httpOnly, path } = req.session.cookie;
    await untrackAccountSession(redis, req.session.user?.accountId, req.sessionID);
    req.session.destroy(error => {
      if (error) return next(storeError(error));

      res.clearCookie("connect.sid", { secure: secure === true, sameSite, httpOnly, path });

      res.json({
        message: "Successfully logged out"
      });
    });
  });

  return router;
}

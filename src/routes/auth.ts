import { ApiError } from "../middleware/errors";
import { Router, type Request } from "express";
import { randomBytes } from "node:crypto";
import type { Client42 } from "../services/intra42";
import type { createOAuthState } from "../services/oauth-state";
import { redisUnavailable } from "../services/redis";

const AUTHORIZE_URL = "https://api.intra.42.fr/oauth/authorize";

function oauthConfig() {
  const clientId = process.env.INTRA42_CLIENT_ID;
  const clientSecret = process.env.INTRA42_CLIENT_SECRET;
  const redirectUri = process.env.INTRA42_REDIRECT_URI;

  if (clientId && clientSecret && redirectUri) {
    return { clientId, clientSecret, redirectUri };
  }
}

export function createAuthRouter(
  { fetch42 }: Client42,
  states: ReturnType<typeof createOAuthState>,
  redisBacked: boolean
) {
  const router = Router();
  const storeError = (error: unknown) => redisBacked ? redisUnavailable() : error;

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

    let user: { id: number; login: string; name: string };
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
      } | null;
      if (typeof profile?.id !== "number" || !Number.isSafeInteger(profile.id) ||
          typeof profile.login !== "string" || !profile.login ||
          typeof profile.displayname !== "string") {
        throw new Error("Invalid 42 OAuth profile");
      }

      user = { id: profile.id, login: profile.login, name: profile.displayname };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to authenticate with 42");
    }

    req.session.regenerate(error => {
      if (error) return next(storeError(error));

      req.session.user = user;
      req.session.save(error => {
        if (error) return next(storeError(error));

        const returnUrl: string | undefined = req.app.get("oauth return URL");
        res.redirect(returnUrl ?? `${req.baseUrl}/me`);
      });
    });
  });

  // Current authenticated student
  router.get("/me", (req, res) => {
    if (!req.session.user) {
      res.status(401).json({
        error: "Not authenticated"
      });
      return;
    }

    res.json(req.session.user);
  });

  // Logout
  router.post("/logout", async (req, res, next) => {
    const origin = req.get("Origin");
    if (origin && origin !== req.app.get("frontend origin")) {
      res.status(403).json({ error: "Origin is not allowed" });
      return;
    }

    if (req.session.oauthState) await states.consume(req.sessionID, req.session.oauthState);
    const { secure, sameSite, httpOnly, path } = req.session.cookie;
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

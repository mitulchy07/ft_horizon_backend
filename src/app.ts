import { existsSync } from "node:fs";
import { resolve } from "node:path";
import express, { type RequestHandler } from "express";
import cors from "cors";
import session from "express-session";
import { readEnvironment } from "./config/environment";
import { setupSwagger } from "./docs/swagger";
import { handleError } from "./middleware/errors";
import { createAuthRouter } from "./routes/auth";
import { createAvatarHandler } from "./routes/avatar";
import { createDataRouter } from "./routes/data";
import { create42Client } from "./services/intra42";
import { createOAuthState } from "./services/oauth-state";
import { redisUnavailable, type Redis } from "./services/redis";
import { createLegalRouter, type LegalDocuments } from "./routes/legal";

export async function createApp({ legalDocuments = {}, now = Date.now, redis }: {
  legalDocuments?: LegalDocuments;
  now?: () => number;
  redis?: Redis;
} = {}) {
  const app = express();
  const config = readEnvironment();
  if ((config.production || config.redisUrl) && !redis?.isReady) {
    throw new Error("A connected Redis client is required");
  }
  const upstream = create42Client(redis);

  app.disable("x-powered-by");
  app.set("frontend origin", config.frontendOrigin);
  app.set("oauth return URL", config.oauthReturnUrl);

  if (config.trustProxy) app.set("trust proxy", 1);

  app.use(cors({ origin: config.frontendOrigin, credentials: true }));
  const authRoutes = createAuthRouter(upstream, createOAuthState(redis, now), Boolean(redis));
  const store = redis ? new (await import("connect-redis")).RedisStore({
    client: redis, prefix: "horizon:session:"
  }) : undefined;
  const authSession = session({
    secret: config.sessionSecret,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: config.production ? true : "auto",
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000
    }
  });

  setupSwagger(app);
  const requireSession: RequestHandler = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (redis && !redis.isReady) return next(redisUnavailable());
    authSession(req, res, error => next(error && redis ? redisUnavailable() : error));
  };
  app.use(["/api/v1/auth", "/api/auth"], requireSession, authRoutes);
  if (config.avatarDelivery) {
    app.get("/api/v1/students/:login/avatar", (_req, res, next) => {
      res.set("Cross-Origin-Resource-Policy", "same-site");
      next();
    }, requireSession, createAvatarHandler(upstream, redis));
  }
  app.use("/api/v1/legal", createLegalRouter(legalDocuments));
  app.use(["/api/v1", "/api"], createDataRouter(upstream));
  app.use("/api", (_req, res) => res.status(404).json({ error: "API endpoint not found" }));
  if (process.env.SERVE_FRONTEND === "1") {
    const frontend = resolve(__dirname, "../frontend/dist");
    if (!existsSync(resolve(frontend, "index.html"))) {
      throw new Error("The frontend build is missing");
    }
    app.use(express.static(frontend));
  }

  app.use(handleError);
  return app;
}

import "dotenv/config";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import session from "express-session";

import routes from "./routes";
import authRoutes from "./auth";
import { setupSwagger } from "./swagger";

const app = express();

const SESSION_SECRET = process.env.SESSION_SECRET;

if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET is missing");
}

const configuredFrontend = process.env.FRONTEND_URL;
const frontendOrigin = configuredFrontend || "http://localhost:5173";

if (configuredFrontend) {
  const url = new URL(configuredFrontend);
  const localDevelopment = process.env.NODE_ENV !== "production" &&
    url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (configuredFrontend !== url.origin || (url.protocol !== "https:" && !localDevelopment)) {
    throw new Error("FRONTEND_URL must be an HTTPS origin without a trailing slash");
  }
  app.set("oauth return URL", new URL("/#dashboard", url).href);
}

app.set("frontend origin", frontendOrigin);
app.use(cors({
  origin: frontendOrigin,
  credentials: true
}));

if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}

app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" ? true : "auto",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

app.use("/api/auth", authRoutes);
app.use("/api", routes);

setupSwagger(app);

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof URIError) {
    res.status(400).json({ error: "Invalid request URL" });
    return;
  }

  console.error(error);
  res.status(500).json({ error: "Internal server error" });
};

app.use(handleError);

const PORT = Number(process.env.PORT || 3000);

const server = app.listen(PORT, () => {
  const address = server.address();
  if (address && typeof address !== "string") {
    console.log(`42 Horizon running at http://localhost:${address.port}`);
  }
});

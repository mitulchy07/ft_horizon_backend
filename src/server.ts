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

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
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

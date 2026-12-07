import type { ErrorRequestHandler } from "express";

export class ApiError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) {
    super(message);
  }
}

export const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) {
    if (error.retryAfter !== undefined) res.set("Retry-After", String(error.retryAfter));
    res.status(error.status).json({ error: error.message });
    return;
  }

  if (error instanceof URIError) {
    res.status(400).json({ error: "Invalid request URL" });
    return;
  }

  if (error && typeof error === "object" && "status" in error &&
      (error.status === 400 || error.status === 413)) {
    res.status(error.status).json({ error: error.status === 413 ? "Request body is too large" : "Invalid request body" });
    return;
  }

  console.error("Unhandled API error", error instanceof Error ? error.name : "UnknownError");
  res.status(500).json({ error: "Internal server error" });
};

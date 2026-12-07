import "express-session";

declare module "express-session" {
  interface SessionData {
    oauthState?: string;
    user?: {
      id: number;
      login: string;
      name: string;
      accountId?: number;
      username?: string;
      email?: string | null;
      intraLogin?: string | null;
      identityProvider?: "local" | "42";
      verified42Role?: "student" | "staff" | null;
      authVersion?: number;
      authenticatedAt?: number;
    };
  }
}

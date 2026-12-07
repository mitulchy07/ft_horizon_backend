import { randomUUID } from "node:crypto";
import { Resend } from "resend";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EmailTransport = { send(mail: Mail): Promise<void> };

export function createMockEmailTransport() {
  const messages: Mail[] = [];
  return {
    messages,
    async send(mail: Mail) { messages.push(mail); }
  } satisfies EmailTransport & { messages: Mail[] };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character] ?? character);
}

type ResendClient = Pick<Resend, "emails">;

export function createResendTransport(apiKey: string, from: string, client = new Resend(apiKey)): EmailTransport {
  return createResendTransportWithClient(client, from);
}

function retryDelay(headers: Record<string, string> | null, attempt: number) {
  const retryAfter = headers && Object.entries(headers).find(([name]) => name.toLowerCase() === "retry-after")?.[1];
  const seconds = retryAfter && Number(retryAfter);
  if (seconds && Number.isFinite(seconds)) return Math.min(seconds * 1000, 10_000);
  const date = retryAfter ? Date.parse(retryAfter) - Date.now() : 0;
  if (date > 0) return Math.min(date, 10_000);
  return 250 * 2 ** attempt;
}

function createResendTransportWithClient(client: ResendClient, from: string): EmailTransport {
  return {
    async send(mail) {
      const idempotencyKey = randomUUID();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const result = await client.emails.send({ from, ...mail }, {
            idempotencyKey,
            signal: AbortSignal.timeout(8000)
          });
          if (!result.error) return;
          const status = result.error.statusCode;
          if (status !== null && status !== 429 && status < 500) throw new Error("Email delivery failed");
          if (attempt === 2) throw new Error("Email delivery failed");
          await new Promise(resolve => setTimeout(resolve, retryDelay(result.headers, attempt)));
        } catch (error) {
          if (error instanceof Error && error.message === "Email delivery failed") throw error;
          if (attempt === 2) throw new Error("Email delivery failed");
          await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
        }
      }
      throw new Error("Email delivery failed");
    }
  };
}

const copy = {
  en: {
    verifySubject: "Verify your 42 Horizon email",
    verifyTitle: "Verify your email address",
    verifyText: "Open 42 Horizon and confirm your email address.",
    resetSubject: "Reset your 42 Horizon password",
    resetTitle: "Reset your password",
    resetText: "Open 42 Horizon to choose a new password."
  },
  fr: {
    verifySubject: "Vérifiez votre adresse e-mail 42 Horizon",
    verifyTitle: "Vérifiez votre adresse e-mail",
    verifyText: "Ouvrez 42 Horizon et confirmez votre adresse e-mail.",
    resetSubject: "Réinitialisez votre mot de passe 42 Horizon",
    resetTitle: "Réinitialisez votre mot de passe",
    resetText: "Ouvrez 42 Horizon pour choisir un nouveau mot de passe."
  },
  ar: {
    verifySubject: "تحقّق من بريدك الإلكتروني في 42 Horizon",
    verifyTitle: "تحقّق من عنوان بريدك الإلكتروني",
    verifyText: "افتح 42 Horizon وأكّد عنوان بريدك الإلكتروني.",
    resetSubject: "أعِد تعيين كلمة مرور 42 Horizon",
    resetTitle: "إعادة تعيين كلمة المرور",
    resetText: "افتح 42 Horizon لاختيار كلمة مرور جديدة."
  }
} as const;

export function createEmailService(transport: EmailTransport, frontendUrl: string) {
  async function send(kind: "verify" | "reset", email: string, token: string, language: string) {
    const locale = language in copy ? language as keyof typeof copy : "en";
    const text = copy[locale];
    const page = kind === "verify" ? "verify-email" : "reset-password";
    const link = new URL(`/#${page}?token=${encodeURIComponent(token)}`, frontendUrl).href;
    const subject = kind === "verify" ? text.verifySubject : text.resetSubject;
    const title = kind === "verify" ? text.verifyTitle : text.resetTitle;
    const description = kind === "verify" ? text.verifyText : text.resetText;
    await transport.send({
      to: email,
      subject,
      text: `${description}\n\n${link}`,
      html: `<html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p><p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p></body></html>`
    });
  }
  return {
    sendVerification: (email: string, token: string, language: string) => send("verify", email, token, language),
    sendPasswordReset: (email: string, token: string, language: string) => send("reset", email, token, language)
  };
}

export type EmailService = ReturnType<typeof createEmailService>;

export type RegistrationInput = {
  username: string;
  email: string;
  password: string;
};

const usernamePattern = /^[a-zA-Z0-9_-]{1,50}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[+0-9(). -]*$/;

export function parseRegistration(input: unknown): RegistrationInput | undefined {
  if (!input || typeof input !== "object") return;
  const body = input as Record<string, unknown>;
  if (typeof body.username !== "string" || typeof body.email !== "string" ||
      typeof body.password !== "string") return;

  const username = body.username.trim().toLowerCase();
  const email = body.email.trim().toLowerCase();
  const password = body.password;
  const passwordLength = [...password].length;
  if (!usernamePattern.test(username) || email.length > 254 || !emailPattern.test(email) ||
      passwordLength < 12 || passwordLength > 128 || Buffer.byteLength(password, "utf8") > 1024) return;

  return { username, email, password };
}

export function parseCredentials(input: unknown) {
  if (!input || typeof input !== "object") return;
  const body = input as Record<string, unknown>;
  if (typeof body.email !== "string" || typeof body.password !== "string") return;
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email) || [...body.password].length > 128 ||
      Buffer.byteLength(body.password, "utf8") > 1024) return;
  return { email, password: body.password };
}

export function parseNewPassword(input: unknown) {
  if (!input || typeof input !== "object") return;
  const body = input as Record<string, unknown>;
  if (typeof body.password !== "string") return;
  const length = [...body.password].length;
  if (length < 12 || length > 128 || Buffer.byteLength(body.password, "utf8") > 1024) return;
  return body.password;
}

export function parseContact(input: unknown) {
  if (!input || typeof input !== "object") return;
  const body = input as Record<string, unknown>;
  if (typeof body.address !== "string" || typeof body.phone !== "string") return;
  const address = body.address.trim();
  const phone = body.phone.trim();
  if (address.length > 300 || phone.length > 40 || !phonePattern.test(phone)) return;
  return { address: address || null, phone: phone || null };
}

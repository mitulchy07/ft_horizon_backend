import argon2 from "argon2";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const saltBytes = 16;
const hashBytes = 64;
const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32
} as const;

function verifyLegacyScrypt(password: string, salt: Buffer, expected: Buffer) {
  return new Promise<boolean>((resolve, reject) => {
    scrypt(password, salt, hashBytes, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 }, (error, key) => {
      if (error) return reject(error);
      resolve(key.length === expected.length && timingSafeEqual(key, expected));
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(saltBytes);
  const hash = await argon2.hash(password, { ...argonOptions, salt });
  return { salt, hash: Buffer.from(hash, "utf8") };
}

export function needsPasswordRehash(hash: Buffer) {
  return !hash.toString("utf8").startsWith("$argon2id$");
}

export async function verifyPassword(password: string, salt: Buffer, expected: Buffer) {
  const encoded = expected.toString("utf8");
  if (encoded.startsWith("$argon2id$")) {
    try {
      return await argon2.verify(encoded, password);
    } catch {
      return false;
    }
  }
  return verifyLegacyScrypt(password, salt, expected);
}

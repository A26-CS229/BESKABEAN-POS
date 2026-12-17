import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const SCRYPT_KEY_LENGTH = 64;

export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(plainPassword, salt, SCRYPT_KEY_LENGTH).toString(
    "hex"
  );
  return `scrypt$${salt}$${derivedKey}`;
}

export function verifyPassword(
  plainPassword: string,
  storedHash: string
): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, storedKeyHex] = parts;
  if (!salt || !storedKeyHex) return false;

  try {
    const derived = scryptSync(plainPassword, salt, SCRYPT_KEY_LENGTH);
    const stored = Buffer.from(storedKeyHex, "hex");
    if (derived.length !== stored.length) return false;
    return timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

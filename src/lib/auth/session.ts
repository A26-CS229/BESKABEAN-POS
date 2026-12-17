import { isValidAppUserRole, type AppUserRole, type AuthUser } from "./roles";

export const SESSION_COOKIE_NAME = "beskabean_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

interface SessionPayload {
  sub: string;
  username: string;
  fullName: string;
  role: AppUserRole;
  exp: number;
}

const DEV_FALLBACK_SECRET = "beskabean-pos-local-dev-secret-change-in-prod-32b";

function getSessionSecret(): string {
  const configured = process.env.AUTH_SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!configured || configured.length < 32) {
      throw new Error(
        "[auth] AUTH_SESSION_SECRET must be configured with at least 32 characters in production."
      );
    }
    return configured;
  }
  if (configured && configured.length >= 16) {
    return configured;
  }
  return configured || DEV_FALLBACK_SECRET;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded =
    input.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Creates an HMAC-SHA256 signed session token (Web Crypto API — works in both
 * Next.js Route Handlers and Edge/Proxy runtime).
 */
export async function signSessionToken(
  user: AuthUser,
  ttlSeconds = SESSION_MAX_AGE_SECONDS
): Promise<string> {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };

  const encoder = new TextEncoder();
  const encodedPayload = bytesToBase64Url(
    encoder.encode(JSON.stringify(payload))
  );
  const key = await importHmacKey(getSessionSecret());
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(encodedPayload)
  );
  const encodedSignature = bytesToBase64Url(new Uint8Array(signatureBuffer));
  return `${encodedPayload}.${encodedSignature}`;
}

/**
 * Verifies signature & expiry of a signed session token and returns the AuthUser.
 */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<AuthUser | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSignature] = parts;
  if (!encodedPayload || !encodedSignature) return null;

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey(getSessionSecret());
    const signatureBytes = base64UrlToBytes(encodedSignature);
    const sigBuffer = new ArrayBuffer(signatureBytes.byteLength);
    new Uint8Array(sigBuffer).set(signatureBytes);

    const valid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      sigBuffer,
      encoder.encode(encodedPayload)
    );
    if (!valid) return null;

    const payloadJson = new TextDecoder().decode(
      base64UrlToBytes(encodedPayload)
    );
    const parsed = JSON.parse(payloadJson) as Partial<SessionPayload>;

    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.username !== "string" ||
      typeof parsed.fullName !== "string" ||
      !isValidAppUserRole(parsed.role) ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      id: parsed.sub,
      username: parsed.username,
      fullName: parsed.fullName,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function buildSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

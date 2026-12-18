import { AppError } from "@/lib/api/errors";
import { checkRateLimit, getClientIp } from "@/lib/api/rateLimit";
import { ok, withErrorHandler } from "@/lib/api/response";
import { authenticateUser } from "@/lib/auth/defaultUsers";
import { ROLE_ALLOWED_TABS, ROLE_DEFAULT_TAB } from "@/lib/auth/roles";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth/session";
import { loginSchema, parseBody } from "@/lib/validation";

const LOGIN_RATE_LIMIT = {
  maxRequests: 15,
  windowMs: 60_000,
};

const LOGIN_ACCOUNT_RATE_LIMIT = {
  maxRequests: 20,
  windowMs: 60_000,
};

const LOGIN_IP_RATE_LIMIT = {
  maxRequests: 40,
  windowMs: 60_000,
};

export const POST = withErrorHandler(
  "POST /api/auth/login",
  async (req: Request) => {
    const body = await parseBody(loginSchema, req);
    const clientIp = getClientIp(req);
    const normalizedUsername = body.username.trim().toLowerCase();
    const rateKey = `login:${clientIp}:${normalizedUsername}`;
    const accountRateKey = `login:account:${normalizedUsername}`;
    const ipRateKey = `login:ip:${clientIp}`;
    const rateCheck = checkRateLimit(rateKey, LOGIN_RATE_LIMIT);
    const accountRateCheck = checkRateLimit(accountRateKey, LOGIN_ACCOUNT_RATE_LIMIT);
    const ipRateCheck = checkRateLimit(ipRateKey, LOGIN_IP_RATE_LIMIT);
    if (!rateCheck.allowed || !accountRateCheck.allowed || !ipRateCheck.allowed) {
      const retryAfter = Math.max(
        rateCheck.retryAfterSeconds,
        accountRateCheck.retryAfterSeconds,
        ipRateCheck.retryAfterSeconds
      );
      throw new AppError(
        "RATE_LIMITED",
        `Terlalu banyak percobaan login. Silakan coba lagi dalam ${retryAfter} detik.`,
        429
      );
    }

    const user = await authenticateUser(body.username, body.password);

    if (!user) {
      throw new AppError(
        "UNAUTHORIZED",
        "Username atau password salah, atau akun tidak aktif.",
        401
      );
    }

    const token = await signSessionToken(user);
    const response = ok({
      user,
      allowedTabs: [...ROLE_ALLOWED_TABS[user.role]],
      defaultTab: ROLE_DEFAULT_TAB[user.role],
      message: `Login berhasil sebagai ${user.fullName}.`,
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions()
    );
    return response;
  }
);

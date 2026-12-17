import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { authenticateUser } from "@/lib/auth/defaultUsers";
import { ROLE_ALLOWED_TABS, ROLE_DEFAULT_TAB } from "@/lib/auth/roles";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth/session";
import { loginSchema, parseBody } from "@/lib/validation";

export const POST = withErrorHandler(
  "POST /api/auth/login",
  async (req: Request) => {
    const body = await parseBody(loginSchema, req);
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

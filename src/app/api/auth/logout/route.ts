import { ok, withErrorHandler } from "@/lib/api/response";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";

export const POST = withErrorHandler("POST /api/auth/logout", async () => {
  const response = ok({ message: "Berhasil logout." });
  response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
  return response;
});

import { connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { getCurrentSessionUser } from "@/lib/auth/guard";
import { ROLE_ALLOWED_TABS, ROLE_DEFAULT_TAB } from "@/lib/auth/roles";

export const GET = withErrorHandler("GET /api/auth/me", async () => {
  await connection();
  const user = await getCurrentSessionUser();

  if (!user) {
    return ok({
      authenticated: false,
      user: null,
      allowedTabs: [],
      defaultTab: null,
    });
  }

  return ok({
    authenticated: true,
    user,
    allowedTabs: [...ROLE_ALLOWED_TABS[user.role]],
    defaultTab: ROLE_DEFAULT_TAB[user.role],
  });
});

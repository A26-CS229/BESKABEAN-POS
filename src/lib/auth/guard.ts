import { cookies } from "next/headers";
import { AppError } from "@/lib/api/errors";
import { ROLE_LABELS, type AppUserRole, type AuthUser } from "./roles";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./session";

export async function getCurrentSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      "Sesi tidak valid atau telah berakhir. Silakan login terlebih dahulu.",
      401
    );
  }
  return user;
}

export async function requireRole(
  allowedRoles: readonly AppUserRole[],
  featureLabel?: string
): Promise<AuthUser> {
  const user = await requireAuth();
  if (!allowedRoles.includes(user.role)) {
    const target = featureLabel ? ` fitur ${featureLabel}` : " sumber daya ini";
    throw new AppError(
      "FORBIDDEN",
      `Akses ditolak. Peran ${ROLE_LABELS[user.role]} (${user.role}) tidak memiliki izin untuk mengakses${target}.`,
      403
    );
  }
  return user;
}

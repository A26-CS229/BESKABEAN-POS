import { UserRole } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "./password";
import type { AppUserRole, AuthUser } from "./roles";

export interface DefaultAccountSpec {
  id: string;
  username: string;
  fullName: string;
  role: AppUserRole;
  prismaRole: UserRole;
  password: string;
}

export function getDefaultAccounts(): DefaultAccountSpec[] {
  return [
    {
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Anas Gilang Pratama (Owner/PIC)",
      role: "owner",
      prismaRole: UserRole.OWNER,
      password: process.env.SEED_OWNER_PASSWORD?.trim() || "owner123",
    },
    {
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Staf Kasir BeskaBean",
      role: "kasir",
      prismaRole: UserRole.KASIR,
      password: process.env.SEED_KASIR_PASSWORD?.trim() || "kasir123",
    },
    {
      id: "USR-DEV-01",
      username: "developer",
      fullName: "Developer Tim A26-CS229",
      role: "developer",
      prismaRole: UserRole.DEVELOPER,
      password: process.env.SEED_DEVELOPER_PASSWORD?.trim() || "dev123",
    },
  ];
}

export function fromPrismaUserRole(role: UserRole): AppUserRole {
  switch (role) {
    case UserRole.OWNER:
      return "owner";
    case UserRole.KASIR:
      return "kasir";
    case UserRole.DEVELOPER:
      return "developer";
  }
}

export async function seedDefaultUsers(): Promise<number> {
  const accounts = getDefaultAccounts();
  let count = 0;
  for (const acc of accounts) {
    await prisma.user.upsert({
      where: { username: acc.username },
      update: {
        fullName: acc.fullName,
        role: acc.prismaRole,
        isActive: true,
      },
      create: {
        id: acc.id,
        username: acc.username,
        fullName: acc.fullName,
        role: acc.prismaRole,
        passwordHash: hashPassword(acc.password),
        isActive: true,
      },
    });
    count++;
  }
  return count;
}

/**
 * Authenticates a user against the PostgreSQL `users` table (auto-seeding the
 * 3 default accounts if the `users` table exists but has 0 rows).
 * If the `users` table has not been migrated yet (Prisma P2021) or DB is offline
 * in local demo mode, falls back safely to the configured default accounts.
 */
export async function authenticateUser(
  usernameInput: string,
  passwordInput: string
): Promise<AuthUser | null> {
  const username = usernameInput.trim().toLowerCase();

  try {
    const existingCount = await prisma.user.count();
    if (existingCount === 0) {
      await seedDefaultUsers();
    }

    const user = await prisma.user.findUnique({
      where: { username },
    });
    if (!user || !user.isActive) {
      return null;
    }

    const isPasswordValid = verifyPassword(passwordInput, user.passwordHash);
    if (!isPasswordValid) {
      return null;
    }

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: fromPrismaUserRole(user.role),
    };
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";

    // Only allow fallback if users table hasn't been migrated yet (P2021) or explicitly enabled
    const allowFallback =
      code === "P2021" ||
      process.env.ALLOW_UNMIGRATED_DEMO_AUTH === "true" ||
      process.env.NODE_ENV !== "production";

    if (!allowFallback) {
      throw err;
    }

    console.warn(
      `[auth] Database users table unavailable (${code || "conn"}), verifying against default accounts fallback.`
    );
    const match = getDefaultAccounts().find(
      (acc) => acc.username === username && acc.password === passwordInput
    );
    if (!match) return null;

    return {
      id: match.id,
      username: match.username,
      fullName: match.fullName,
      role: match.role,
    };
  }
}

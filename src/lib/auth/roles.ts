export type AppUserRole = "owner" | "kasir" | "developer";

export type AppTab =
  | "dashboard"
  | "pos"
  | "inventory"
  | "recipes"
  | "forecast"
  | "chat";

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: AppUserRole;
}

export const ROLE_LABELS: Record<AppUserRole, string> = {
  owner: "Owner / PIC",
  kasir: "Kasir",
  developer: "Developer",
};

export const ROLE_DESCRIPTIONS: Record<AppUserRole, string> = {
  owner:
    "Akses penuh ke Dashboard, Stok & Opname, Resep & HPP, Prediksi AI, dan Chatbot (tanpa Kasir POS).",
  kasir:
    "Akses ke Kasir POS (Auto-BOM) dan Ringkasan Operasional Dashboard terbatas.",
  developer:
    "Akses penuh ke seluruh fitur termasuk Kasir POS, Analitik, AI, dan Reset Data Demo.",
};

export const ROLE_ALLOWED_TABS: Record<AppUserRole, readonly AppTab[]> = {
  owner: ["dashboard", "inventory", "recipes", "forecast", "chat"],
  kasir: ["pos", "dashboard"],
  developer: ["dashboard", "pos", "inventory", "recipes", "forecast", "chat"],
};

export const ROLE_DEFAULT_TAB: Record<AppUserRole, AppTab> = {
  owner: "dashboard",
  kasir: "pos",
  developer: "dashboard",
};

export function isValidAppUserRole(value: unknown): value is AppUserRole {
  return value === "owner" || value === "kasir" || value === "developer";
}

export function canAccessTab(role: AppUserRole, tab: AppTab): boolean {
  return ROLE_ALLOWED_TABS[role].includes(tab);
}

export function canUsePos(role: AppUserRole): boolean {
  return role === "kasir" || role === "developer";
}

export function canCancelOrders(role: AppUserRole): boolean {
  return role === "kasir" || role === "developer";
}

export function canViewFullOwnerDashboard(role: AppUserRole): boolean {
  return role === "owner" || role === "developer";
}

export function canManageInventory(role: AppUserRole): boolean {
  return role === "owner" || role === "developer";
}

export function canManageRecipes(role: AppUserRole): boolean {
  return role === "owner" || role === "developer";
}

export function canViewForecast(role: AppUserRole): boolean {
  return role === "owner" || role === "developer";
}

export function canUseChatbot(role: AppUserRole): boolean {
  return role === "owner" || role === "developer";
}

export function canResetDemoData(role: AppUserRole): boolean {
  return role === "developer";
}

export function canViewMlMonitoring(role: AppUserRole): boolean {
  return role === "developer";
}

import { connection } from "next/server";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";

type ResolvedMonitoringConfig =
  | { configured: false; embedUrl: null; externalUrl: null }
  | { configured: true; embedUrl: string; externalUrl: string };

function isAllowedMonitoringUrl(parsed: URL): boolean {
  if (parsed.protocol === "https:") return true;
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  ) {
    return true;
  }
  return false;
}

function resolveMonitoringConfig(rawValue: string | undefined): ResolvedMonitoringConfig {
  const trimmed = rawValue?.trim() ?? "";
  if (!trimmed) {
    return { configured: false, embedUrl: null, externalUrl: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(
      "AI_SERVICE_UNAVAILABLE",
      "Format STREAMLIT_MONITORING_URL tidak valid. Gunakan URL HTTPS yang lengkap.",
      503
    );
  }

  if (!isAllowedMonitoringUrl(parsed)) {
    throw new AppError(
      "AI_SERVICE_UNAVAILABLE",
      "STREAMLIT_MONITORING_URL wajib memakai HTTPS (atau HTTP khusus localhost untuk pengembangan).",
      503
    );
  }

  parsed.username = "";
  parsed.password = "";

  const external = new URL(parsed.toString());
  external.searchParams.delete("embed");
  external.searchParams.delete("embedded");
  external.searchParams.delete("embed_options");
  external.searchParams.delete("sidebar");

  const embed = new URL(external.toString());
  embed.searchParams.set("embed", "true");
  // Use `sidebar=collapsed` instead of `embedded=1`: Streamlit Cloud treats legacy
  // `embedded` params as non-embed and returns 303 to `share.streamlit.io/-/auth/app`.
  embed.searchParams.set("sidebar", "collapsed");
  embed.searchParams.append("embed_options", "light_theme");
  embed.searchParams.append("embed_options", "show_padding");

  return {
    configured: true,
    embedUrl: embed.toString(),
    externalUrl: external.toString(),
  };
}

export const GET = withErrorHandler("GET /api/ai/monitoring", async () => {
  await connection();
  await requireRole(["developer"], "Monitoring Model ML");

  const config = resolveMonitoringConfig(process.env.STREAMLIT_MONITORING_URL);
  const response = ok(config);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Cookie");
  return response;
});

import { NextResponse, connection } from "next/server";
import { buildAiServiceUrl } from "@/lib/ai/aiServiceClient";
import { withErrorHandler } from "@/lib/api/response";
import { prisma } from "@/lib/prisma";

interface ServiceHealthStatus {
  status: "up" | "down" | "unconfigured";
  latencyMs?: number;
  message?: string;
}

async function checkDatabase(): Promise<ServiceHealthStatus> {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "up", latencyMs: Date.now() - startedAt };
  } catch (err) {
    console.error(
      "[health] PostgreSQL check failed:",
      err instanceof Error ? err.message : String(err)
    );
    return {
      status: "down",
      latencyMs: Date.now() - startedAt,
      message: "Koneksi PostgreSQL tidak tersedia.",
    };
  }
}

async function checkAiService(): Promise<ServiceHealthStatus> {
  const baseUrl = process.env.AI_SERVICE_URL?.trim();
  if (!baseUrl) {
    return {
      status: "unconfigured",
      message: "AI_SERVICE_URL belum diset; mode fallback aktif.",
    };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3_000);

  try {
    const res = await fetch(buildAiServiceUrl(baseUrl, "health"), {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.ok) {
      return { status: "up", latencyMs: Date.now() - startedAt };
    }
    return {
      status: "down",
      latencyMs: Date.now() - startedAt,
      message: `ai-service merespons HTTP ${res.status}.`,
    };
  } catch {
    return {
      status: "down",
      latencyMs: Date.now() - startedAt,
      message: "ai-service tidak merespons dalam 3 detik.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export const GET = withErrorHandler("GET /api/health", async () => {
  await connection();
  const [database, aiService] = await Promise.all([
    checkDatabase(),
    checkAiService(),
  ]);

  const healthy = database.status === "up";
  const status = healthy
    ? aiService.status === "down"
      ? "degraded"
      : "ok"
    : "unhealthy";

  return NextResponse.json(
    {
      success: healthy,
      status,
      timestamp: new Date().toISOString(),
      services: {
        api: { status: "up" },
        database,
        aiService,
      },
    },
    { status: healthy ? 200 : 503 }
  );
});

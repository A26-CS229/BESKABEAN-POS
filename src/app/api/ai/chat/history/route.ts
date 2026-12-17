import { connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { assertChatSessionOwnership } from "@/lib/services/chatService";
import { chatHistoryQuerySchema, parseQuery } from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/ai/chat/history",
  async (req: Request) => {
    await connection();
    const user = await requireRole(["owner", "developer"], "Riwayat AI Chatbot");

    const url = new URL(req.url);
    const { sessionId, limit } = parseQuery(
      chatHistoryQuerySchema,
      url.searchParams
    );

    await assertChatSessionOwnership(sessionId, user.id);

    const recentRows = await prisma.chatMessage.findMany({
      where: { sessionId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        role: true,
        content: true,
        isOutOfScope: true,
        source: true,
        latencyMs: true,
        createdAt: true,
      },
    });
    const rows = recentRows.reverse();

    return ok({
      sessionId,
      messages: rows.map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        isOutOfScope: row.isOutOfScope,
        source: row.source,
        latencyMs: row.latencyMs,
        createdAt: row.createdAt.toISOString(),
      })),
    });
  }
);

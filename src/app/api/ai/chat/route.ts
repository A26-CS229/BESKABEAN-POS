import { AppError } from "@/lib/api/errors";
import { checkRateLimit, getClientIp } from "@/lib/api/rateLimit";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { processChatMessage } from "@/lib/services/chatService";
import { chatRequestSchema, parseBody } from "@/lib/validation";

const CHAT_RATE_LIMIT = {
  maxRequests: 10,
  windowMs: 60_000,
};

export const POST = withErrorHandler(
  "POST /api/ai/chat",
  async (req: Request) => {
    const user = await requireRole(["owner", "developer"], "AI Chatbot");

    const clientKey = `ai-chat:${user.id}:${getClientIp(req)}`;
    const rate = checkRateLimit(clientKey, CHAT_RATE_LIMIT);
    if (!rate.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        `Terlalu banyak permintaan ke Asisten AI. Silakan coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        429
      );
    }

    const body = await parseBody(chatRequestSchema, req);
    const result = await processChatMessage({
      message: body.message,
      sessionId: body.sessionId,
    });

    return ok({
      sessionId: result.sessionId,
      reply: result.reply,
      source: result.source,
      isOutOfScope: result.isOutOfScope,
      ...(result.notice ? { notice: result.notice } : {}),
    });
  }
);

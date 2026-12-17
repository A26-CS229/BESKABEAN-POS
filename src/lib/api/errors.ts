export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "INSUFFICIENT_STOCK"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  | "AI_SERVICE_UNAVAILABLE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ValidationIssue {
  field: string;
  message: string;
}

export class AppError extends Error {
  public readonly code: ApiErrorCode;
  public readonly status: number;
  public readonly details?: ValidationIssue[];

  constructor(
    code: ApiErrorCode,
    message: string,
    status: number,
    details?: ValidationIssue[]
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface PrismaLikeError {
  code?: string;
  meta?: {
    target?: string[] | string;
    field_name?: string;
  };
}

function isPrismaLikeError(err: unknown): err is PrismaLikeError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
  );
}

export function mapUnknownError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }

  if (isPrismaLikeError(err)) {
    switch (err.code) {
      case "P2025":
        return new AppError("NOT_FOUND", "Data yang diminta tidak ditemukan.", 404);
      case "P2002": {
        const target = Array.isArray(err.meta?.target)
          ? err.meta.target.join(", ")
          : err.meta?.target;
        const suffix = target ? ` (${target})` : "";
        return new AppError(
          "CONFLICT",
          `Data dengan nilai yang sama sudah terdaftar${suffix}.`,
          409
        );
      }
      case "P2003":
        return new AppError(
          "CONFLICT",
          "Operasi tidak dapat dilakukan karena data masih terhubung dengan catatan lain.",
          409
        );
      case "P2000":
        return new AppError(
          "VALIDATION_ERROR",
          "Nilai input terlalu panjang untuk kolom database.",
          400
        );
      default:
        break;
    }
  }

  return new AppError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan internal pada server. Silakan coba beberapa saat lagi.",
    500
  );
}

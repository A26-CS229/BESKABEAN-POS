export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "INSUFFICIENT_STOCK"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  | "AI_SERVICE_UNAVAILABLE"
  | "DATABASE_UNAVAILABLE"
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
  cause?: {
    code?: string;
  };
  meta?: {
    target?: string[] | string;
    field_name?: string;
  };
}

function getErrorCodes(err: unknown): {
  code?: string;
  causeCode?: string;
  meta?: PrismaLikeError["meta"];
} {
  if (typeof err !== "object" || err === null) {
    return {};
  }
  const candidate = err as {
    code?: unknown;
    cause?: { code?: unknown };
    meta?: PrismaLikeError["meta"];
  };
  const code = typeof candidate.code === "string" ? candidate.code : undefined;
  const causeCode =
    candidate.cause &&
    typeof candidate.cause === "object" &&
    typeof candidate.cause.code === "string"
      ? candidate.cause.code
      : undefined;
  return { code, causeCode, meta: candidate.meta };
}

const TRANSIENT_DB_ERROR_CODES = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "P2024",
  "P2028",
  "57P01",
  "57P02",
  "57P03",
  "53300",
  "08000",
  "08003",
  "08006",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ECONNRESET",
]);

const TRANSIENT_DB_MESSAGE_PATTERN =
  /timeout exceeded when trying to connect|connection terminated|socket hang up|cant reach database server|can't reach database server/i;

export function mapUnknownError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }

  const { code, causeCode, meta } = getErrorCodes(err);
  const effectiveCode = code ?? causeCode;

  if (
    (effectiveCode && TRANSIENT_DB_ERROR_CODES.has(effectiveCode)) ||
    (causeCode && TRANSIENT_DB_ERROR_CODES.has(causeCode)) ||
    (err instanceof Error && TRANSIENT_DB_MESSAGE_PATTERN.test(err.message))
  ) {
    return new AppError(
      "DATABASE_UNAVAILABLE",
      "Koneksi database sedang sibuk atau tidak tersedia. Silakan coba beberapa saat lagi.",
      503
    );
  }

  if (effectiveCode) {
    switch (effectiveCode) {
      case "P2025":
        return new AppError("NOT_FOUND", "Data yang diminta tidak ditemukan.", 404);
      case "P2002": {
        const target = Array.isArray(meta?.target)
          ? meta.target.join(", ")
          : meta?.target;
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
      case "P2020":
      case "22003":
        return new AppError(
          "VALIDATION_ERROR",
          "Nilai numerik melebihi batas kapasitas penyimpanan.",
          400
        );
      case "23514":
        return new AppError(
          "VALIDATION_ERROR",
          "Nilai input melanggar batasan integritas data.",
          400
        );
      default:
        if (causeCode === "P2020" || causeCode === "22003") {
          return new AppError(
            "VALIDATION_ERROR",
            "Nilai numerik melebihi batas kapasitas penyimpanan.",
            400
          );
        }
        if (causeCode === "23514") {
          return new AppError(
            "VALIDATION_ERROR",
            "Nilai input melanggar batasan integritas data.",
            400
          );
        }
        break;
    }
  }

  return new AppError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan internal pada server. Silakan coba beberapa saat lagi.",
    500
  );
}

import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import {
  type ApiErrorCode,
  type ValidationIssue,
  mapUnknownError,
} from "./errors";

export function ok<T extends Record<string, unknown>>(
  payload: T,
  status = 200
) {
  return NextResponse.json({ success: true, ...payload }, { status });
}

export function fail(
  code: ApiErrorCode,
  message: string,
  status: number,
  details?: ValidationIssue[]
) {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details && details.length > 0 ? { details } : {}),
      },
      message,
    },
    { status }
  );
}

export function withErrorHandler<TArgs extends unknown[]>(
  routeLabel: string,
  handler: (...args: TArgs) => Promise<Response>
): (...args: TArgs) => Promise<Response> {
  return async (...args: TArgs): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err) {
      unstable_rethrow(err);
      const appError = mapUnknownError(err);
      if (appError.status >= 500) {
        console.error(
          JSON.stringify({
            route: routeLabel,
            code: appError.code,
            status: appError.status,
            message: err instanceof Error ? err.message : String(err),
          })
        );
      }
      return fail(
        appError.code,
        appError.message,
        appError.status,
        appError.details
      );
    }
  };
}

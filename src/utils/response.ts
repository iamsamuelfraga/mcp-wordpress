// src/utils/response.ts
import type { ToolMeta, ToolResponse } from '../types.js';
import { WPError, type ErrorCode } from './errors.js';

export function ok<T>(
  data: T,
  meta: { request_id: string; duration_ms: number; cached?: boolean; warnings?: string[] }
): ToolResponse<T> {
  const m: ToolMeta = {
    request_id: meta.request_id,
    duration_ms: meta.duration_ms,
  };
  if (meta.cached !== undefined) m.cached = meta.cached;
  if (meta.warnings !== undefined && meta.warnings.length > 0) m.warnings = meta.warnings;
  return { ok: true, data, meta: m };
}

export function fail(
  code: ErrorCode,
  message: string,
  request_id: string,
  details?: unknown
): {
  ok: false;
  error: { code: ErrorCode; message: string; request_id: string; details?: unknown };
} {
  return {
    ok: false,
    error: { code, message, request_id, ...(details !== undefined ? { details } : {}) },
  };
}

export function failFromError(
  err: unknown,
  request_id: string
): {
  ok: false;
  error: { code: ErrorCode; message: string; request_id: string; details?: unknown };
} {
  if (err instanceof WPError) {
    return fail(err.code, err.message, request_id, err.details);
  }
  const message = err instanceof Error ? err.message : String(err);
  return fail('network', message, request_id);
}

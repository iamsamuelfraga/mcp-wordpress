export type ErrorCode =
  | 'auth_failed'
  | 'not_found'
  | 'forbidden'
  | 'rate_limited'
  | 'validation'
  | 'wp_rest_error'
  | 'mode_blocked'
  | 'confirm_required'
  | 'timeout'
  | 'network';

export class WPError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;
  readonly httpStatus?: number;

  constructor(code: ErrorCode, message: string, details?: unknown, httpStatus?: number) {
    super(message);
    this.name = 'WPError';
    this.code = code;
    if (details !== undefined) this.details = details;
    if (httpStatus !== undefined) this.httpStatus = httpStatus;
  }
}

interface WPRestErrorBody {
  code: string;
  message: string;
  data?: { status?: number; [k: string]: unknown };
}

export function mapWPRestError(httpStatus: number, body: WPRestErrorBody): WPError {
  if (body.code === 'rest_no_route') {
    return new WPError(
      'wp_rest_error',
      'REST API route not found. Check that your WordPress permalink structure is not set to "Plain" (Settings → Permalinks).',
      body,
      httpStatus
    );
  }

  if (
    httpStatus === 401 ||
    body.code === 'rest_not_logged_in' ||
    body.code === 'rest_authentication_failed'
  ) {
    return new WPError(
      'auth_failed',
      'Authentication failed. Verify WP_USER and that WP_APP_PASSWORD is a valid Application Password (24 chars, displayed as 6 groups of 4 in WP Admin).',
      body,
      httpStatus
    );
  }

  if (httpStatus === 403 || body.code === 'rest_forbidden' || body.code === 'rest_cannot_view') {
    return new WPError('forbidden', body.message ?? 'Forbidden', body, httpStatus);
  }

  if (httpStatus === 404 || /invalid_id$/.test(body.code) || /_not_found$/.test(body.code)) {
    return new WPError('not_found', body.message ?? 'Not found', body, httpStatus);
  }

  if (httpStatus === 429 || body.code === 'too_many_requests') {
    return new WPError('rate_limited', body.message ?? 'Rate limited by server', body, httpStatus);
  }

  if (httpStatus === 400 || body.code?.startsWith('rest_invalid_param')) {
    return new WPError('validation', body.message ?? 'Validation failed', body, httpStatus);
  }

  return new WPError(
    'wp_rest_error',
    body.message ?? `WordPress REST error (HTTP ${httpStatus})`,
    body,
    httpStatus
  );
}

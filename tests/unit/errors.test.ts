import { describe, it, expect } from 'vitest';
import { WPError, mapWPRestError } from '../../src/utils/errors.js';

describe('WPError', () => {
  it('preserves code, message, and details', () => {
    const err = new WPError('auth_failed', 'bad creds', { user: 'x' });
    expect(err.code).toBe('auth_failed');
    expect(err.message).toBe('bad creds');
    expect(err.details).toEqual({ user: 'x' });
    expect(err.name).toBe('WPError');
  });
});

describe('mapWPRestError', () => {
  it('maps rest_forbidden to forbidden', () => {
    const err = mapWPRestError(403, { code: 'rest_forbidden', message: 'no perm' });
    expect(err.code).toBe('forbidden');
  });

  it('maps rest_post_invalid_id to not_found', () => {
    const err = mapWPRestError(404, { code: 'rest_post_invalid_id', message: 'missing' });
    expect(err.code).toBe('not_found');
  });

  it('maps 401 to auth_failed with actionable hint', () => {
    const err = mapWPRestError(401, { code: 'rest_not_logged_in', message: 'unauth' });
    expect(err.code).toBe('auth_failed');
    expect(err.message).toContain('Application Password');
  });

  it('maps rest_no_route to actionable wp_rest_error', () => {
    const err = mapWPRestError(404, { code: 'rest_no_route', message: 'no route' });
    expect(err.code).toBe('wp_rest_error');
    expect(err.message).toContain('permalink');
  });

  it('maps 429 to rate_limited', () => {
    const err = mapWPRestError(429, { code: 'too_many_requests', message: 'slow down' });
    expect(err.code).toBe('rate_limited');
  });

  it('falls back to wp_rest_error for unknown codes', () => {
    const err = mapWPRestError(500, { code: 'something_weird', message: 'oops' });
    expect(err.code).toBe('wp_rest_error');
  });
});

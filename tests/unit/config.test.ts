import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig, ConfigError } from '../../src/config.js';

describe('loadConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (
        k.startsWith('WP_') ||
        [
          'MODE',
          'TOOLSETS',
          'RATE_LIMIT_RPS',
          'CACHE_TTL_SECONDS',
          'LOG_LEVEL',
          'AUDIT_LOG_PATH',
          'SEO_PROVIDER',
          'TIMEOUT_MS',
        ].includes(k)
      ) {
        delete process.env[k];
      }
    }
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('loads minimal valid config', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    const cfg = loadConfig();
    expect(cfg.wp.url).toBe('https://example.com');
    expect(cfg.wp.user).toBe('admin');
    expect(cfg.wp.appPassword).toBe('aaaabbbbccccddddeeeeffff');
    expect(cfg.mode).toBe('safe');
    expect(cfg.rateLimitRps).toBe(10);
    expect(cfg.cacheTtlSeconds).toBe(300);
  });

  it('strips trailing slash from WP_URL', () => {
    process.env.WP_URL = 'https://example.com/';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(loadConfig().wp.url).toBe('https://example.com');
  });

  it('normalizes Application Password spaces', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = '  aaaa  bbbb cccc dddd eeee ffff  ';
    expect(loadConfig().wp.appPassword).toBe('aaaabbbbccccddddeeeeffff');
  });

  it('throws ConfigError when WP_URL missing', () => {
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('throws ConfigError on invalid WP_URL', () => {
    process.env.WP_URL = 'not-a-url';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('throws ConfigError when Application Password is wrong length', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'too short';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('parses MODE correctly', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    process.env.MODE = 'read-only';
    expect(loadConfig().mode).toBe('read-only');
  });

  it('parses TOOLSETS into a Set', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    process.env.TOOLSETS = 'posts,system';
    const cfg = loadConfig();
    expect(cfg.toolsets.has('posts')).toBe(true);
    expect(cfg.toolsets.has('system')).toBe(true);
    expect(cfg.toolsets.has('media')).toBe(false);
  });
});

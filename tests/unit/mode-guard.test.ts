import { describe, it, expect } from 'vitest';
import { ModeGuard } from '../../src/utils/mode-guard.js';
import { WPError } from '../../src/utils/errors.js';

describe('ModeGuard', () => {
  it('read-only mode allows read', () => {
    const g = new ModeGuard('read-only');
    expect(() => g.require('read')).not.toThrow();
  });

  it('read-only mode blocks write-safe', () => {
    const g = new ModeGuard('read-only');
    expect(() => g.require('write-safe')).toThrow(WPError);
  });

  it('safe mode allows read, write-safe, publish, delete-trash', () => {
    const g = new ModeGuard('safe');
    expect(() => g.require('read')).not.toThrow();
    expect(() => g.require('write-safe')).not.toThrow();
    expect(() => g.require('publish')).not.toThrow();
    expect(() => g.require('delete-trash')).not.toThrow();
  });

  it('safe mode blocks hard-delete and bulk', () => {
    const g = new ModeGuard('safe');
    expect(() => g.require('hard-delete')).toThrow(WPError);
    expect(() => g.require('bulk')).toThrow(WPError);
  });

  it('full mode allows everything', () => {
    const g = new ModeGuard('full');
    expect(() => g.require('read')).not.toThrow();
    expect(() => g.require('write-safe')).not.toThrow();
    expect(() => g.require('publish')).not.toThrow();
    expect(() => g.require('delete-trash')).not.toThrow();
    expect(() => g.require('hard-delete')).not.toThrow();
    expect(() => g.require('bulk')).not.toThrow();
  });

  it('throws WPError with code mode_blocked', () => {
    const g = new ModeGuard('read-only');
    try {
      g.require('write-safe');
      expect.fail('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(WPError);
      expect((e as WPError).code).toBe('mode_blocked');
    }
  });
});

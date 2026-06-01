import { describe, it, expect } from 'vitest';
import {
  confirmTokenForFindReplace,
  confirmTokenForBulkSeo,
} from '../../../src/tools/bulk/helpers/confirm-token.js';

describe('confirmTokenForFindReplace', () => {
  it('produces a deterministic token from the find string', () => {
    const a = confirmTokenForFindReplace('hello world');
    const b = confirmTokenForFindReplace('hello world');
    expect(a).toBe(b);
    expect(a).toMatch(/^BULK_FIND_REPLACE_[a-f0-9]{8}$/);
  });

  it('different inputs produce different tokens', () => {
    expect(confirmTokenForFindReplace('a')).not.toBe(confirmTokenForFindReplace('b'));
  });
});

describe('confirmTokenForBulkSeo', () => {
  it('produces a deterministic token from a filter object', () => {
    const a = confirmTokenForBulkSeo({ status: 'publish', category: 5 });
    const b = confirmTokenForBulkSeo({ category: 5, status: 'publish' }); // different key order
    expect(a).toBe(b);
    expect(a).toMatch(/^BULK_UPDATE_SEO_[a-f0-9]{8}$/);
  });

  it('different filters produce different tokens', () => {
    expect(confirmTokenForBulkSeo({ category: 1 })).not.toBe(
      confirmTokenForBulkSeo({ category: 2 })
    );
  });
});

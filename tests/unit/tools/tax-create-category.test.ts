import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { createCategoryTool } from '../../../src/tools/taxonomies/create-category.js';

const created = {
  id: 30,
  count: 0,
  description: 'Movies and music',
  link: 'https://example.com/category/entertainment/',
  name: 'Entertainment',
  slug: 'entertainment',
  taxonomy: 'category',
  parent: 0,
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown>; cacheInvalidatePrefixes?: string[] };
}

describe('wp_taxonomies_create_category', () => {
  it('creates a category', async () => {
    const client = mockClient(created);
    const result = await createCategoryTool(client).handler({
      name: 'Entertainment',
      description: 'Movies and music',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ name: 'Entertainment', description: 'Movies and music' });
  });

  it('supports parent for hierarchy', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'Sub', parent: 30 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ name: 'Sub', parent: 30 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('invalidates categories cache', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/categories');
  });

  it('audits create', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_taxonomies_create_category');
  });

  it('rejects empty name', async () => {
    const client = mockClient(created);
    const result = await createCategoryTool(client).handler({ name: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});

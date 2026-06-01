import { describe, it, expect, vi } from 'vitest';
import { bulkFindReplaceTool } from '../../../src/tools/bulk/find-replace.js';
import type { WPClient } from '../../../src/wp-client.js';
import { confirmTokenForFindReplace } from '../../../src/tools/bulk/helpers/confirm-token.js';

const samplePosts = [
  {
    id: 1,
    title: { rendered: 'A' },
    content: {
      rendered: '<p>Hello old text here</p>',
      raw: '<p>Hello old text here</p>',
      protected: false,
    },
    status: 'publish',
    slug: 'a',
    link: 'https://example.com/a',
  },
  {
    id: 2,
    title: { rendered: 'B' },
    content: { rendered: '<p>No match</p>', raw: '<p>No match</p>', protected: false },
    status: 'publish',
    slug: 'b',
    link: 'https://example.com/b',
  },
  {
    id: 3,
    title: { rendered: 'C' },
    content: {
      rendered: '<p>old text x2 old text</p>',
      raw: '<p>old text x2 old text</p>',
      protected: false,
    },
    status: 'publish',
    slug: 'c',
    link: 'https://example.com/c',
  },
];

function mockClient(): {
  client: WPClient;
  request: ReturnType<typeof vi.fn>;
} {
  const request = vi.fn((path: string, opts?: { method?: string; body?: { content?: string } }) => {
    if (path.includes('/wp/v2/posts/') && opts?.method === 'POST') {
      const idMatch = path.match(/\/posts\/(\d+)$/);
      const id = idMatch ? Number(idMatch[1]) : 0;
      const post = samplePosts.find((p) => p.id === id);
      return Promise.resolve({
        ...post,
        content: {
          rendered: opts.body?.content ?? '',
          raw: opts.body?.content ?? '',
          protected: false,
        },
      });
    }
    return Promise.resolve(samplePosts);
  });
  const client = {
    request,
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'full' },
  } as unknown as WPClient;
  return { client, request };
}

describe('wp_bulk_find_replace', () => {
  it('dry-run reports candidates without writing', async () => {
    const { client, request } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        dry_run: boolean;
        affected_count: number;
        confirm_token: string;
        sample: Array<{ id: number; replacements: number }>;
      };
      expect(data.dry_run).toBe(true);
      expect(data.affected_count).toBe(2); // posts 1 and 3 match
      expect(data.confirm_token).toBe(confirmTokenForFindReplace('old text'));
      expect(data.sample.find((s) => s.id === 1)?.replacements).toBe(1);
      expect(data.sample.find((s) => s.id === 3)?.replacements).toBe(2);
    }
    // No POST calls in dry run
    interface RequestCall {
      0: string;
      1?: { method?: string; body?: { content?: string } };
    }
    const writes = (request.mock.calls as unknown as RequestCall[]).filter(
      (c) => c[1]?.method === 'POST'
    );
    expect(writes).toHaveLength(0);
  });

  it('apply mode (dry_run=false) writes only matching posts', async () => {
    const { client, request } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
      dry_run: false,
      confirm: confirmTokenForFindReplace('old text'),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { applied: number; failed: number };
      expect(data.applied).toBe(2);
      expect(data.failed).toBe(0);
    }
    interface RequestCall {
      0: string;
      1: { method?: string; body: { content: string } };
    }
    const writes = (request.mock.calls as unknown as RequestCall[]).filter(
      (c) => c[1]?.method === 'POST'
    );
    expect(writes).toHaveLength(2);
    expect(writes[0][1].body.content).toContain('new text');
    expect(writes[0][1].body.content).not.toContain('old text');
  });

  it('apply mode without correct confirm token errors confirm_required', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
      dry_run: false,
      confirm: 'WRONG',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('requires bulk tier (MODE=full)', async () => {
    const { client } = mockClient();
    await bulkFindReplaceTool(client).handler({ find: 'x', replace: 'y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('bulk');
  });

  it('rejects empty find string', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({ find: '', replace: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects find equal to replace (no-op)', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({ find: 'same', replace: 'same' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
